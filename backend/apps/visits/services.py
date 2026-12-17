"""Domain services for visit approval, rejection, check-in, and check-out workflows."""

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from apps.auditlogs.models import AuditLog
from apps.qrpasses.models import QRPass
from apps.qrpasses.services import issue_qr_pass_for_visit

from .models import Visit

SECURITY_VISIBLE_VISIT_STATUSES = {
    Visit.Status.APPROVED,
    Visit.Status.CHECKED_IN,
    Visit.Status.CHECKED_OUT,
}


def record_visit_audit(
    *,
    action: str,
    visit: Visit,
    actor=None,
    ip_address: str | None = None,
    metadata: dict | None = None,
) -> AuditLog:
    """Persist an immutable AuditLog entry for visit lifecycle transitions."""
    audit_user = actor if (actor and getattr(actor, "is_authenticated", False)) else None
    entry = AuditLog(
        user=audit_user,
        action=action,
        entity_type="Visit",
        entity_id=str(visit.id),
        metadata=metadata or {},
        ip_address=ip_address,
    )
    entry.full_clean()
    entry.save()
    return entry


@transaction.atomic
def approve_visit(
    *,
    visit: Visit,
    actor,
    issue_qr: bool = True,
    expires_hours: int = 12,
    follow_up_notes: str | None = None,
    ai_summary: str | None = None,
    scheduled_date=None,
    ip_address: str | None = None,
) -> tuple[Visit, QRPass | None]:
    """Approve a PENDING visit and optionally issue a signed QR pass."""
    visit = Visit.objects.select_for_update().select_related("visitor").get(id=visit.id)
    if visit.status != Visit.Status.PENDING:
        raise ValidationError(f"Only PENDING visits can be approved (current status: {visit.status}).")

    visit.status = Visit.Status.APPROVED
    if follow_up_notes is not None:
        visit.follow_up_notes = follow_up_notes.strip()
    if ai_summary is not None:
        visit.ai_summary = ai_summary.strip()
    if scheduled_date is not None:
        visit.scheduled_date = scheduled_date
    visit.full_clean()
    visit.save()

    record_visit_audit(
        action="VISIT_APPROVED",
        visit=visit,
        actor=actor,
        ip_address=ip_address,
        metadata={
            "visitor_id": str(visit.visitor_id),
            "issue_qr": issue_qr,
        },
    )

    qr_pass = None
    if issue_qr:
        qr_pass = issue_qr_pass_for_visit(
            visit=visit,
            actor=actor,
            expires_hours=expires_hours,
            ip_address=ip_address,
        )

    return visit, qr_pass


@transaction.atomic
def reject_visit(
    *,
    visit: Visit,
    actor,
    reason: str = "",
    ip_address: str | None = None,
) -> Visit:
    """Reject a PENDING visit and record the decision in AuditLog."""
    visit = Visit.objects.select_for_update().select_related("visitor").get(id=visit.id)
    if visit.status != Visit.Status.PENDING:
        raise ValidationError(f"Only PENDING visits can be rejected (current status: {visit.status}).")

    cleaned_reason = (reason or "").strip()
    visit.status = Visit.Status.REJECTED
    if cleaned_reason:
        prefix = f"{visit.follow_up_notes.strip()}\n" if visit.follow_up_notes.strip() else ""
        visit.follow_up_notes = f"{prefix}Rejection reason: {cleaned_reason}"
    visit.full_clean()
    visit.save()

    record_visit_audit(
        action="VISIT_REJECTED",
        visit=visit,
        actor=actor,
        ip_address=ip_address,
        metadata={
            "visitor_id": str(visit.visitor_id),
            "reason": cleaned_reason,
        },
    )
    return visit


@transaction.atomic
def checkin_visit(
    *,
    visit: Visit,
    actor,
    ip_address: str | None = None,
) -> Visit:
    """Manually check in an APPROVED visit and mark any unused QR passes used."""
    visit = Visit.objects.select_for_update().select_related("visitor").get(id=visit.id)
    if visit.status != Visit.Status.APPROVED:
        raise ValidationError(f"Only APPROVED visits can be checked in (current status: {visit.status}).")

    now = timezone.now()
    visit.status = Visit.Status.CHECKED_IN
    visit.check_in_time = now
    visit.arrival_confirmed = True
    visit.full_clean()
    visit.save()

    QRPass.objects.filter(visit=visit, is_used=False).update(is_used=True)

    record_visit_audit(
        action="VISIT_CHECKED_IN",
        visit=visit,
        actor=actor,
        ip_address=ip_address,
        metadata={"via": "manual_staff", "visitor_id": str(visit.visitor_id)},
    )
    return visit


@transaction.atomic
def checkout_visit(
    *,
    visit: Visit,
    actor,
    follow_up_notes: str | None = None,
    ip_address: str | None = None,
) -> Visit:
    """Check out a CHECKED_IN visit and record the timestamp."""
    visit = Visit.objects.select_for_update().select_related("visitor").get(id=visit.id)
    if visit.status != Visit.Status.CHECKED_IN:
        raise ValidationError(f"Only CHECKED_IN visits can be checked out (current status: {visit.status}).")

    now = timezone.now()
    visit.status = Visit.Status.CHECKED_OUT
    visit.check_out_time = now
    if follow_up_notes is not None and follow_up_notes.strip():
        visit.follow_up_notes = follow_up_notes.strip()
    visit.full_clean()
    visit.save()

    record_visit_audit(
        action="VISIT_CHECKED_OUT",
        visit=visit,
        actor=actor,
        ip_address=ip_address,
        metadata={"visitor_id": str(visit.visitor_id)},
    )
    return visit
