"""Domain services for HMAC-signed QR pass generation, PDF rendering, scanning, check-in, and check-out."""

import base64
from datetime import timedelta
import hashlib
import hmac
from io import BytesIO
import secrets
import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone
from reportlab.graphics.barcode import qr
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.pagesizes import A5
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

from apps.auditlogs.models import AuditLog
from apps.visitors.services import extract_client_ip
from apps.visits.models import Visit

from .models import QRPass


def _get_qr_signing_secret() -> bytes:
    secret = (settings.QR_SIGNING_SECRET or settings.SECRET_KEY).strip()
    return secret.encode("utf-8")


def _compute_signature(*, pass_id_hex: str, visit_id_hex: str, visitor_id_hex: str, nonce: str) -> str:
    message = f"{pass_id_hex}:{visit_id_hex}:{visitor_id_hex}:{nonce}".encode("utf-8")
    digest = hmac.new(_get_qr_signing_secret(), message, hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).decode("ascii").rstrip("=")


def build_signed_token(
    *,
    pass_id: uuid.UUID,
    visit_id: uuid.UUID,
    visitor_id: uuid.UUID,
    nonce: str | None = None,
) -> str:
    """Create a versioned HMAC-SHA256 signed opaque QR token containing zero PII."""
    token_nonce = nonce or secrets.token_urlsafe(12)
    sig = _compute_signature(
        pass_id_hex=pass_id.hex,
        visit_id_hex=visit_id.hex,
        visitor_id_hex=visitor_id.hex,
        nonce=token_nonce,
    )
    return f"v1.{pass_id.hex}.{token_nonce}.{sig}"


def verify_token_signature(qr_pass: QRPass, presented_token: str) -> bool:
    """Verify exact token match and HMAC signature using constant-time comparison."""
    parts = presented_token.split(".")
    if len(parts) != 4 or parts[0] != "v1":
        return False

    _, pass_hex, nonce, provided_sig = parts
    if pass_hex != qr_pass.id.hex or not nonce or not provided_sig:
        return False

    expected_sig = _compute_signature(
        pass_id_hex=qr_pass.id.hex,
        visit_id_hex=qr_pass.visit_id.hex,
        visitor_id_hex=qr_pass.visitor_id.hex,
        nonce=nonce,
    )
    return hmac.compare_digest(provided_sig, expected_sig) and hmac.compare_digest(
        presented_token, qr_pass.secure_token
    )


def record_qr_audit(
    *,
    action: str,
    entity_type: str = "QRPass",
    entity_id: str = "",
    actor=None,
    ip_address: str | None = None,
    metadata: dict | None = None,
) -> AuditLog:
    """Persist an immutable AuditLog entry for QR/security events without storing raw tokens."""
    audit_user = actor if (actor and getattr(actor, "is_authenticated", False)) else None
    entry = AuditLog(
        user=audit_user,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        metadata=metadata or {},
        ip_address=ip_address,
    )
    entry.full_clean()
    entry.save()
    return entry


@transaction.atomic
def issue_qr_pass_for_visit(
    *,
    visit: Visit,
    actor=None,
    expires_hours: int = 12,
    ip_address: str | None = None,
) -> QRPass:
    """Issue a single-visit signed QRPass for an APPROVED visit, superseding prior unused passes."""
    visit = Visit.objects.select_for_update().select_related("visitor").get(id=visit.id)
    if visit.status != Visit.Status.APPROVED:
        raise ValidationError(
            f"QR passes can only be generated for APPROVED visits (current status: {visit.status})."
        )

    now = timezone.now()
    QRPass.objects.filter(visit=visit, is_used=False).update(is_used=True)

    pass_id = uuid.uuid4()
    token = build_signed_token(
        pass_id=pass_id,
        visit_id=visit.id,
        visitor_id=visit.visitor_id,
    )
    qr_pass = QRPass(
        id=pass_id,
        visitor=visit.visitor,
        visit=visit,
        secure_token=token,
        issued_at=now,
        expires_at=now + timedelta(hours=expires_hours),
        is_used=False,
    )
    qr_pass.full_clean()
    qr_pass.save()

    record_qr_audit(
        action="QR_PASS_ISSUED",
        entity_type="QRPass",
        entity_id=str(qr_pass.id),
        actor=actor,
        ip_address=ip_address,
        metadata={
            "visit_id": str(visit.id),
            "visitor_id": str(visit.visitor_id),
            "expires_at": qr_pass.expires_at.isoformat(),
        },
    )
    return qr_pass


def render_qr_pass_pdf(qr_pass: QRPass) -> bytes:
    """Render a downloadable PDF pass whose QR code contains strictly the opaque signed token."""
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A5, topMargin=28, bottomMargin=28)
    styles = getSampleStyleSheet()

    qr_widget = qr.QrCodeWidget(qr_pass.secure_token)
    bounds = qr_widget.getBounds()
    width = bounds[2] - bounds[0]
    height = bounds[3] - bounds[1]
    target_size = 170
    drawing = Drawing(
        target_size,
        target_size,
        transform=[target_size / width, 0, 0, target_size / height, 0, 0],
    )
    drawing.add(qr_widget)

    elements = [
        Paragraph("GUESTRA — iGrid Laboratory Visitor Pass", styles["Title"]),
        Spacer(1, 8),
        Paragraph(f"Visitor: {qr_pass.visitor.full_name}", styles["Normal"]),
        Paragraph(f"Host: {qr_pass.visitor.host_name}", styles["Normal"]),
        Paragraph(f"Visit Status: {qr_pass.visit.status}", styles["Normal"]),
        Paragraph(f"Issued: {qr_pass.issued_at.strftime('%Y-%m-%d %H:%M UTC')}", styles["Normal"]),
        Paragraph(f"Expires: {qr_pass.expires_at.strftime('%Y-%m-%d %H:%M UTC')}", styles["Normal"]),
        Spacer(1, 14),
        drawing,
        Spacer(1, 12),
        Paragraph(
            "Present this QR pass at the iGrid Laboratory security desk for single-use gate check-in.",
            styles["Italic"],
        ),
        Paragraph(f"Pass Reference: {qr_pass.id}", styles["Normal"]),
    ]
    doc.build(elements)
    return buffer.getvalue()


def _validate_qr_pass_for_use(qr_pass: QRPass | None, token: str, now) -> tuple[bool, str, str]:
    if not qr_pass:
        return False, "not_found", "QR pass was not found or is invalid."

    if not verify_token_signature(qr_pass, token):
        return False, "invalid_signature", "QR pass signature check failed (tampered token)."

    if qr_pass.visit.status == Visit.Status.CHECKED_OUT:
        return False, "already_checked_out", "Visit is already CHECKED_OUT; QR pass cannot be reused."

    if qr_pass.is_used:
        return False, "already_used", "QR pass has already been used or superseded."

    if qr_pass.visit.status == Visit.Status.CHECKED_IN:
        return False, "already_checked_in", "Visitor is already CHECKED_IN; duplicate check-in is blocked."

    if qr_pass.expires_at <= now:
        return False, "expired", "QR pass has expired."

    if qr_pass.visit.status != Visit.Status.APPROVED:
        return (
            False,
            "visit_not_approved",
            f"Visit status is {qr_pass.visit.status}; only APPROVED visits can check in.",
        )

    return True, "ok", "QR pass is valid for check-in."


@transaction.atomic
def verify_qr_pass(
    *,
    raw_token: str,
    actor=None,
    consume_checkin: bool = False,
    ip_address: str | None = None,
) -> dict:
    """Validate an incoming QR pass token on the backend and optionally check in the visit."""
    token = (raw_token or "").strip()
    now = timezone.now()

    def _fail(reason: str, message: str, qr_pass: QRPass | None = None) -> dict:
        record_qr_audit(
            action="QR_PASS_SCAN_FAILED",
            entity_type="QRPass",
            entity_id=str(qr_pass.id) if qr_pass else "",
            actor=actor,
            ip_address=ip_address,
            metadata={
                "reason": reason,
                "visit_id": str(qr_pass.visit_id) if qr_pass else "",
            },
        )
        return {
            "valid": False,
            "reason": reason,
            "detail": message,
            "checked_in": False,
            "qr_pass": qr_pass,
        }

    parts = token.split(".")
    if len(parts) != 4 or parts[0] != "v1":
        return _fail("malformed_token", "QR pass token format is invalid.")

    # Look up by pass_id first so tampered signatures on an existing pass are accurately flagged.
    pass_hex = parts[1]
    qr_pass = None
    try:
        parsed_pass_id = uuid.UUID(hex=pass_hex)
        qr_pass = (
            QRPass.objects.select_for_update()
            .select_related("visit", "visitor")
            .filter(id=parsed_pass_id)
            .first()
        )
    except ValueError:
        qr_pass = None

    if qr_pass is None:
        qr_pass = (
            QRPass.objects.select_for_update()
            .select_related("visit", "visitor")
            .filter(secure_token=token)
            .first()
        )

    is_valid, reason, detail = _validate_qr_pass_for_use(qr_pass, token, now)
    if not is_valid:
        return _fail(reason, detail, qr_pass)

    record_qr_audit(
        action="QR_PASS_SCANNED",
        entity_type="QRPass",
        entity_id=str(qr_pass.id),
        actor=actor,
        ip_address=ip_address,
        metadata={
            "visit_id": str(qr_pass.visit_id),
            "visitor_id": str(qr_pass.visitor_id),
            "consume_checkin": consume_checkin,
        },
    )

    checked_in = False
    if consume_checkin:
        qr_pass.is_used = True
        qr_pass.save(update_fields=["is_used"])

        visit = qr_pass.visit
        visit.status = Visit.Status.CHECKED_IN
        visit.check_in_time = now
        visit.arrival_confirmed = True
        visit.full_clean()
        visit.save(update_fields=["status", "check_in_time", "arrival_confirmed", "updated_at"])
        checked_in = True

        record_qr_audit(
            action="VISIT_CHECKED_IN",
            entity_type="Visit",
            entity_id=str(visit.id),
            actor=actor,
            ip_address=ip_address,
            metadata={"via": "qr_pass", "qr_pass_id": str(qr_pass.id)},
        )

    return {
        "valid": True,
        "reason": "ok",
        "detail": "Visitor checked in via QR pass." if checked_in else "QR pass verified.",
        "checked_in": checked_in,
        "qr_pass": qr_pass,
    }


@transaction.atomic
def security_check_in(
    *,
    token: str = "",
    visit_id=None,
    actor=None,
    ip_address: str | None = None,
) -> dict:
    """Perform single-use security check-in via QR token or approved visit_id."""
    if token and token.strip():
        result = verify_qr_pass(
            raw_token=token,
            actor=actor,
            consume_checkin=True,
            ip_address=ip_address,
        )
        if not result["valid"]:
            raise ValidationError(result["detail"])
        return {
            "visit": result["qr_pass"].visit,
            "qr_pass": result["qr_pass"],
        }

    if not visit_id:
        raise ValidationError("Provide either a QR pass token or a visit_id to check in.")

    visit = Visit.objects.select_for_update().select_related("visitor").filter(id=visit_id).first()
    if not visit:
        raise ValidationError("Visit not found.")
    if visit.status == Visit.Status.CHECKED_IN:
        raise ValidationError("Duplicate check-in blocked: visitor is already CHECKED_IN.")
    if visit.status == Visit.Status.CHECKED_OUT:
        raise ValidationError("Cannot check in: visit is already CHECKED_OUT.")
    if visit.status != Visit.Status.APPROVED:
        raise ValidationError(f"Only APPROVED visits can check in (current status: {visit.status}).")

    now = timezone.now()
    visit.status = Visit.Status.CHECKED_IN
    visit.check_in_time = now
    visit.arrival_confirmed = True
    visit.full_clean()
    visit.save(update_fields=["status", "check_in_time", "arrival_confirmed", "updated_at"])

    QRPass.objects.filter(visit=visit, is_used=False).update(is_used=True)

    record_qr_audit(
        action="VISIT_CHECKED_IN",
        entity_type="Visit",
        entity_id=str(visit.id),
        actor=actor,
        ip_address=ip_address,
        metadata={"via": "security_desk", "visitor_id": str(visit.visitor_id)},
    )
    return {"visit": visit, "qr_pass": visit.qr_passes.order_by("-issued_at").first()}


@transaction.atomic
def security_check_out(
    *,
    visit_id=None,
    token: str = "",
    follow_up_notes: str = "",
    actor=None,
    ip_address: str | None = None,
) -> Visit:
    """Check out a CHECKED_IN visit, blocking check-out before check-in or reuse after check-out."""
    visit = None
    if visit_id:
        visit = Visit.objects.select_for_update().select_related("visitor").filter(id=visit_id).first()
    elif token and token.strip():
        qr_pass = (
            QRPass.objects.select_related("visit", "visitor")
            .filter(secure_token=token.strip())
            .first()
        )
        if not qr_pass:
            raise ValidationError("Invalid QR pass token.")
        if not verify_token_signature(qr_pass, token.strip()):
            raise ValidationError("QR pass signature check failed.")
        visit = Visit.objects.select_for_update().select_related("visitor").get(id=qr_pass.visit_id)
    else:
        raise ValidationError("Provide a visit_id to check out.")

    if not visit:
        raise ValidationError("Visit not found.")

    if visit.status == Visit.Status.CHECKED_OUT:
        raise ValidationError("Visit is already CHECKED_OUT; pass cannot be reused.")

    if visit.status != Visit.Status.CHECKED_IN:
        raise ValidationError(
            f"Check-out before check-in is not permitted (current status: {visit.status})."
        )

    now = timezone.now()
    visit.status = Visit.Status.CHECKED_OUT
    visit.check_out_time = now
    if follow_up_notes and follow_up_notes.strip():
        visit.follow_up_notes = follow_up_notes.strip()
    visit.full_clean()
    visit.save()

    QRPass.objects.filter(visit=visit, is_used=False).update(is_used=True)

    record_qr_audit(
        action="VISIT_CHECKED_OUT",
        entity_type="Visit",
        entity_id=str(visit.id),
        actor=actor,
        ip_address=ip_address,
        metadata={"via": "security_desk", "visitor_id": str(visit.visitor_id)},
    )
    return visit


__all__ = [
    "build_signed_token",
    "extract_client_ip",
    "issue_qr_pass_for_visit",
    "render_qr_pass_pdf",
    "security_check_in",
    "security_check_out",
    "verify_qr_pass",
    "verify_token_signature",
]
