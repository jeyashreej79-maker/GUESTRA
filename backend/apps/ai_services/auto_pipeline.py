"""Automatic <=120-second consented visitor camera capture verification pipeline."""

from io import BytesIO
import time
import uuid

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.files.base import ContentFile
from PIL import Image

from apps.auditlogs.models import AuditLog
from apps.qrpasses.services import verify_qr_pass
from apps.visitors.models import Visitor
from apps.visitors.photo_services import (
    purge_expired_temporary_images,
    store_visitor_photo,
    strip_image_metadata,
    visitor_has_valid_photo_consent,
)
from apps.visits.models import Visit

from .gemini_service import (
    GeminiConfigurationError,
    GeminiServiceError,
    GeminiTimeoutError,
    analyze_visitor_badge_and_scene,
)

try:
    from pyzbar import pyzbar
except ImportError:  # pragma: no cover
    pyzbar = None

AUTO_PROCESS_DEADLINE_SECONDS = 120.0
AUTHORIZED_VISIT_STATUSES = (Visit.Status.APPROVED, Visit.Status.CHECKED_IN)


def _decode_qr_from_bytes(image_bytes: bytes) -> str:
    """Attempt best-effort QR decoding from captured image bytes if pyzbar is installed."""
    if pyzbar is None:
        return ""
    try:
        with Image.open(BytesIO(image_bytes)) as img:
            decoded = pyzbar.decode(img)
        for obj in decoded:
            raw = obj.data.decode("utf-8", errors="ignore").strip()
            if raw:
                return raw
    except Exception:
        return ""
    return ""


def _record_auto_audit(
    *,
    action: str,
    entity_type: str = "AutoCaptureSession",
    entity_id: str = "kiosk-capture",
    actor=None,
    ip_address: str | None = None,
    metadata: dict | None = None,
) -> AuditLog:
    audit_user = actor if (actor and getattr(actor, "is_authenticated", False)) else None
    return AuditLog.objects.create(
        user=audit_user,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        metadata=metadata or {},
        ip_address=ip_address,
    )


def _get_authorized_visit(visitor: Visitor) -> Visit | None:
    return (
        visitor.visits.filter(status__in=AUTHORIZED_VISIT_STATUSES)
        .order_by("-created_at")
        .first()
    )


def _lookup_by_visitor_id(raw_id: str) -> tuple[Visitor | None, Visit | None]:
    cleaned = (raw_id or "").strip()
    if not cleaned:
        return None, None
    try:
        parsed = uuid.UUID(cleaned)
    except ValueError:
        return None, None

    visitor = Visitor.objects.filter(
        id=parsed,
        status=Visitor.Status.ACTIVE,
        data_processing_consent=True,
    ).first()
    if not visitor:
        return None, None
    visit = _get_authorized_visit(visitor)
    if not visit:
        return None, None
    return visitor, visit


def _lookup_by_badge_details(*, badge_name: str, badge_organization: str | None = None) -> tuple[Visitor | None, Visit | None]:
    """Match badge name (+ optional org) strictly against unambiguous authorized records."""
    cleaned_name = (badge_name or "").strip()
    if not cleaned_name:
        return None, None

    qs = Visitor.objects.filter(
        full_name__iexact=cleaned_name,
        status=Visitor.Status.ACTIVE,
        data_processing_consent=True,
        visits__status__in=AUTHORIZED_VISIT_STATUSES,
    ).distinct()
    if badge_organization and badge_organization.strip():
        qs = qs.filter(organization__iexact=badge_organization.strip())

    candidates = list(qs[:2])
    if len(candidates) != 1:
        return None, None
    visitor = candidates[0]
    visit = _get_authorized_visit(visitor)
    if not visit:
        return None, None
    return visitor, visit


def _build_not_found_payload(*, elapsed_ms: int, ai_summary: str | None = None) -> dict:
    return {
        "status": "NOT_FOUND",
        "visitor_found": False,
        "visitor_id": None,
        "visitor_name": None,
        "organization": None,
        "visit_purpose": None,
        "registration_status": None,
        "approval_status": None,
        "expected_host": None,
        "verification_source": None,
        "ai_summary": ai_summary or "No matching visitor record was found.",
        "processing_status": "COMPLETED",
        "processing_time_ms": elapsed_ms,
    }


def process_visitor_capture(
    *,
    uploaded_image,
    photo_consent: bool,
    qr_token: str = "",
    visitor_id: str = "",
    photo_storage_consent: bool = False,
    actor=None,
    ip_address: str | None = None,
    deadline_seconds: float = AUTO_PROCESS_DEADLINE_SECONDS,
) -> tuple[dict, int]:
    """
    Execute the complete automatic visitor capture verification workflow within <=120 seconds.
    Returns (response_payload, http_status_code).
    """
    started_at = time.monotonic()
    deadline = started_at + max(1.0, float(deadline_seconds))

    def _elapsed_ms() -> int:
        return max(1, int((time.monotonic() - started_at) * 1000))

    if not photo_consent:
        _record_auto_audit(
            action="AUTO_CAPTURE_CONSENT_DENIED",
            actor=actor,
            ip_address=ip_address,
            metadata={"reason": "photo_consent_false"},
        )
        raise DjangoValidationError(
            "Explicit photo consent is required before capture processing."
        )

    purge_expired_temporary_images()
    stripped_bytes, ext, mime_type = strip_image_metadata(uploaded_image)

    candidate_qr = (qr_token or "").strip() or _decode_qr_from_bytes(stripped_bytes)
    _record_auto_audit(
        action="AUTO_CAPTURE_RECEIVED",
        actor=actor,
        ip_address=ip_address,
        metadata={
            "mime_type": mime_type,
            "byte_size": len(stripped_bytes),
            "has_qr_token": bool(candidate_qr),
            "photo_consent": True,
            "photo_storage_consent": bool(photo_storage_consent),
        },
    )

    matched_visitor: Visitor | None = None
    matched_visit: Visit | None = None
    verification_source: str | None = None

    # 1. Verify QR token if available
    if candidate_qr:
        qr_res = verify_qr_pass(
            raw_token=candidate_qr,
            actor=actor,
            consume_checkin=False,
            ip_address=ip_address,
        )
        if qr_res.get("valid") and qr_res.get("qr_pass"):
            qr_pass = qr_res["qr_pass"]
            if qr_pass.visitor.data_processing_consent and qr_pass.visitor.status == Visitor.Status.ACTIVE:
                matched_visitor = qr_pass.visitor
                matched_visit = qr_pass.visit
                verification_source = "QR_CODE"

    # 2. Direct visitor reference lookup if provided and not yet matched via QR
    if matched_visitor is None and visitor_id:
        matched_visitor, matched_visit = _lookup_by_visitor_id(visitor_id)
        if matched_visitor is not None:
            verification_source = "AUTHORIZED_DATABASE"

    # 3. Call Gemini Vision when needed (e.g., to extract visible badge/document details or scene summary)
    gemini_result: dict | None = None
    gemini_error: Exception | None = None

    remaining = deadline - time.monotonic()
    if remaining <= 0.25:
        _record_auto_audit(
            action="AUTO_VERIFICATION_TIMEOUT",
            actor=actor,
            ip_address=ip_address,
            metadata={"processing_time_ms": _elapsed_ms()},
        )
        return (
            {
                "status": "TIMEOUT",
                "visitor_found": False,
                "visitor_id": None,
                "visitor_name": None,
                "organization": None,
                "visit_purpose": None,
                "registration_status": None,
                "approval_status": None,
                "expected_host": None,
                "verification_source": None,
                "ai_summary": "Processing timed out after exceeding the 120-second deadline.",
                "processing_status": "TIMEOUT",
                "processing_time_ms": _elapsed_ms(),
            },
            504,
        )

    need_gemini_for_lookup = matched_visitor is None
    try:
        gemini_result = analyze_visitor_badge_and_scene(
            image_bytes=stripped_bytes,
            mime_type=mime_type,
            timeout_budget_seconds=remaining,
        )
    except GeminiTimeoutError as exc:
        gemini_error = exc
        if need_gemini_for_lookup:
            _record_auto_audit(
                action="AUTO_VERIFICATION_TIMEOUT",
                actor=actor,
                ip_address=ip_address,
                metadata={"processing_time_ms": _elapsed_ms()},
            )
            return (
                {
                    "status": "TIMEOUT",
                    "visitor_found": False,
                    "visitor_id": None,
                    "visitor_name": None,
                    "organization": None,
                    "visit_purpose": None,
                    "registration_status": None,
                    "approval_status": None,
                    "expected_host": None,
                    "verification_source": None,
                    "ai_summary": "Processing timed out before Gemini analysis could complete.",
                    "processing_status": "TIMEOUT",
                    "processing_time_ms": _elapsed_ms(),
                },
                504,
            )
    except (GeminiConfigurationError, GeminiServiceError) as exc:
        gemini_error = exc
        if need_gemini_for_lookup:
            _record_auto_audit(
                action="AUTO_VERIFICATION_FAILED",
                actor=actor,
                ip_address=ip_address,
                metadata={
                    "error_type": type(exc).__name__,
                    "processing_time_ms": _elapsed_ms(),
                },
            )
            return (
                {
                    "status": "PROCESSING_FAILED",
                    "visitor_found": False,
                    "visitor_id": None,
                    "visitor_name": None,
                    "organization": None,
                    "visit_purpose": None,
                    "registration_status": None,
                    "approval_status": None,
                    "expected_host": None,
                    "verification_source": None,
                    "ai_summary": "AI processing failed safely. No visitor record could be verified.",
                    "processing_status": "PROCESSING_FAILED",
                    "processing_time_ms": _elapsed_ms(),
                },
                503,
            )

    # 4. If not yet matched via explicit QR/visitor_id, match Gemini badge/QR output against authorized DB
    if matched_visitor is None and gemini_result:
        ocr_qr = (gemini_result.get("qr_text") or "").strip()
        if ocr_qr:
            qr_res = verify_qr_pass(
                raw_token=ocr_qr,
                actor=actor,
                consume_checkin=False,
                ip_address=ip_address,
            )
            if qr_res.get("valid") and qr_res.get("qr_pass"):
                qp = qr_res["qr_pass"]
                if qp.visitor.data_processing_consent and qp.visitor.status == Visitor.Status.ACTIVE:
                    matched_visitor = qp.visitor
                    matched_visit = qp.visit
                    verification_source = "QR_CODE"

        if matched_visitor is None and gemini_result.get("badge_visitor_id"):
            matched_visitor, matched_visit = _lookup_by_visitor_id(
                gemini_result["badge_visitor_id"]
            )
            if matched_visitor is not None:
                verification_source = "AUTHORIZED_DATABASE"

        if matched_visitor is None and gemini_result.get("badge_name"):
            matched_visitor, matched_visit = _lookup_by_badge_details(
                badge_name=gemini_result["badge_name"],
                badge_organization=gemini_result.get("badge_organization"),
            )
            if matched_visitor is not None:
                verification_source = "AUTHORIZED_DATABASE"

    # 5. Return NOT_FOUND cleanly if no authorized record matched
    if matched_visitor is None or matched_visit is None:
        elapsed = _elapsed_ms()
        _record_auto_audit(
            action="AUTO_VERIFICATION_NOT_FOUND",
            actor=actor,
            ip_address=ip_address,
            metadata={"processing_time_ms": elapsed},
        )
        return _build_not_found_payload(elapsed_ms=elapsed), 200

    # 6. Only store image if BOTH explicit photo_storage_consent AND visitor's active photo_consent exist
    if photo_storage_consent and visitor_has_valid_photo_consent(matched_visitor):
        content_file = ContentFile(stripped_bytes, name=f"auto-verified-{matched_visitor.id}{ext}")
        store_visitor_photo(
            visitor=matched_visitor,
            uploaded_file=content_file,
            actor=actor,
            ip_address=ip_address,
        )

    elapsed = _elapsed_ms()
    scene_note = (
        gemini_result.get("scene_summary")
        if gemini_result and gemini_result.get("scene_summary")
        else (
            "Verified via QR pass against authorized visitor records."
            if verification_source == "QR_CODE"
            else "Verified against authorized visitor database."
        )
    )
    if gemini_error is not None and not gemini_result:
        scene_note = "Verified via authorized records (AI scene summary unavailable)."

    _record_auto_audit(
        action="AUTO_VERIFICATION_SUCCESS",
        entity_type="Visitor",
        entity_id=str(matched_visitor.id),
        actor=actor,
        ip_address=ip_address,
        metadata={
            "visit_id": str(matched_visit.id),
            "verification_source": verification_source,
            "processing_time_ms": elapsed,
        },
    )

    return (
        {
            "status": "SUCCESS",
            "visitor_found": True,
            "visitor_id": str(matched_visitor.id),
            "visit_id": str(matched_visit.id),
            "visitor_name": matched_visitor.full_name,
            "organization": matched_visitor.organization or "",
            "visit_purpose": matched_visit.purpose,
            "registration_status": matched_visitor.status,
            "approval_status": matched_visit.status,
            "arrival_confirmed": bool(matched_visit.arrival_confirmed),
            "welcome_announced": bool(matched_visit.welcome_announced),
            "expected_host": matched_visitor.host_name,
            "verification_source": verification_source,
            "ai_summary": scene_note,
            "processing_status": "COMPLETED",
            "processing_time_ms": elapsed,
        },
        200,
    )
