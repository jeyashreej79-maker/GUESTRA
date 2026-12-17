"""Domain services for explicit consent recording, history, withdrawal, and data requests."""

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from apps.auditlogs.models import AuditLog
from apps.visitors.models import Visitor
from apps.visitors.pdf_services import delete_stored_pdf_file
from apps.visitors.photo_services import delete_stored_photo_file

from .models import Consent, DataRequest

VALID_CONSENT_TYPES = {"data_processing", "voice_processing", "photo"}


def record_privacy_audit(
    *,
    action: str,
    entity_type: str,
    entity_id: str,
    actor=None,
    ip_address: str | None = None,
    metadata: dict | None = None,
) -> AuditLog:
    """Persist an immutable AuditLog record for consent or data-request lifecycle events."""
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
def record_visitor_consent(
    *,
    visitor: Visitor,
    data_processing_consent: bool,
    voice_processing_consent: bool,
    photo_consent: bool,
    consent_text_version: str,
    actor=None,
    ip_address: str | None = None,
) -> Consent:
    """
    Append a new timestamped Consent snapshot while closing any prior active consent
    in the history trail, and sync Visitor consent/photo flags.
    """
    if visitor.status == Visitor.Status.ANONYMIZED:
        raise ValidationError("Cannot record new consent for an anonymized visitor profile.")
    if not data_processing_consent:
        raise ValidationError(
            "Explicit data-processing consent is mandatory before storing or updating consent."
        )

    now = timezone.now()
    Consent.objects.filter(visitor=visitor, withdrawn_at__isnull=True).update(
        withdrawn_at=now
    )

    consent = Consent(
        visitor=visitor,
        data_processing_consent=True,
        voice_processing_consent=bool(voice_processing_consent),
        photo_consent=bool(photo_consent),
        consent_text_version=consent_text_version.strip(),
        consent_timestamp=now,
        ip_address=ip_address,
    )
    consent.full_clean()
    consent.save()

    visitor.data_processing_consent = True
    visitor.photo_consent = bool(photo_consent)
    if not photo_consent and visitor.photo_path:
        visitor.photo_path = ""
    if visitor.status == Visitor.Status.PENDING_DELETION:
        visitor.status = Visitor.Status.ACTIVE
    visitor.full_clean()
    visitor.save()

    record_privacy_audit(
        action="CONSENT_RECORDED",
        entity_type="Consent",
        entity_id=str(consent.id),
        actor=actor,
        ip_address=ip_address,
        metadata={
            "visitor_id": str(visitor.id),
            "data_processing_consent": consent.data_processing_consent,
            "voice_processing_consent": consent.voice_processing_consent,
            "photo_consent": consent.photo_consent,
            "consent_text_version": consent.consent_text_version,
        },
    )
    return consent


@transaction.atomic
def withdraw_visitor_consent(
    *,
    visitor: Visitor,
    consent_types: list[str],
    reason: str = "",
    consent_text_version: str = "v1.0",
    actor=None,
    ip_address: str | None = None,
) -> dict:
    """
    Withdraw one or more consent types for a visitor while preserving consent history
    and logging an immutable audit trail entry.
    """
    normalized = {c.strip().lower() for c in consent_types if c and c.strip()}
    if "all" in normalized:
        normalized = set(VALID_CONSENT_TYPES)

    if not normalized or not normalized.issubset(VALID_CONSENT_TYPES):
        raise ValidationError(
            "Specify valid consent types to withdraw: data_processing, voice_processing, photo, or all."
        )

    now = timezone.now()
    active_consent = (
        Consent.objects.filter(visitor=visitor, withdrawn_at__isnull=True)
        .order_by("-consent_timestamp")
        .first()
    )

    if active_consent is None and visitor.status == Visitor.Status.ANONYMIZED:
        raise ValidationError("Visitor consent has already been withdrawn and anonymized.")

    prev_voice = active_consent.voice_processing_consent if active_consent else False
    prev_photo = active_consent.photo_consent if active_consent else visitor.photo_consent
    prev_version = (
        active_consent.consent_text_version
        if active_consent
        else (consent_text_version or "v1.0")
    )

    Consent.objects.filter(visitor=visitor, withdrawn_at__isnull=True).update(
        withdrawn_at=now
    )

    new_consent = None
    data_withdrawn = "data_processing" in normalized

    if data_withdrawn:
        visitor.photo_consent = False
        visitor.photo_path = ""
        if visitor.status != Visitor.Status.ANONYMIZED:
            visitor.status = Visitor.Status.PENDING_DELETION
        visitor.save(update_fields=["photo_consent", "photo_path", "status", "updated_at"])
    else:
        next_voice = False if "voice_processing" in normalized else prev_voice
        next_photo = False if "photo" in normalized else prev_photo

        new_consent = Consent(
            visitor=visitor,
            data_processing_consent=True,
            voice_processing_consent=next_voice,
            photo_consent=next_photo,
            consent_text_version=prev_version,
            consent_timestamp=now,
            ip_address=ip_address,
        )
        new_consent.full_clean()
        new_consent.save()

        visitor.photo_consent = next_photo
        if not next_photo and visitor.photo_path:
            visitor.photo_path = ""
        visitor.full_clean()
        visitor.save()

    record_privacy_audit(
        action="CONSENT_WITHDRAWN",
        entity_type="Visitor",
        entity_id=str(visitor.id),
        actor=actor,
        ip_address=ip_address,
        metadata={
            "withdrawn_types": sorted(normalized),
            "data_processing_withdrawn": data_withdrawn,
            "reason": (reason or "").strip(),
            "new_consent_id": str(new_consent.id) if new_consent else "",
        },
    )

    return {
        "visitor": visitor,
        "withdrawn_types": sorted(normalized),
        "new_active_consent": new_consent,
        "withdrawn_at": now,
    }


@transaction.atomic
def create_data_request(
    *,
    visitor: Visitor,
    request_type: str,
    reason: str,
    actor=None,
    ip_address: str | None = None,
) -> DataRequest:
    """Create a guest data correction, deletion, access export, or withdrawal request."""
    req = DataRequest(
        visitor=visitor,
        request_type=request_type,
        reason=reason.strip(),
        status=DataRequest.Status.PENDING,
    )
    req.full_clean()
    req.save()

    if request_type == DataRequest.RequestType.DELETION and visitor.status == Visitor.Status.ACTIVE:
        visitor.status = Visitor.Status.PENDING_DELETION
        visitor.save(update_fields=["status", "updated_at"])

    record_privacy_audit(
        action="DATA_REQUEST_CREATED",
        entity_type="DataRequest",
        entity_id=str(req.id),
        actor=actor,
        ip_address=ip_address,
        metadata={
            "visitor_id": str(visitor.id),
            "request_type": req.request_type,
        },
    )
    return req


@transaction.atomic
def resolve_data_request(
    *,
    data_request: DataRequest,
    new_status: str,
    resolution_note: str = "",
    actor=None,
    ip_address: str | None = None,
) -> DataRequest:
    """Resolve a pending/in-review DataRequest and anonymize visitor data on deletion completion."""
    if data_request.status in (DataRequest.Status.COMPLETED, DataRequest.Status.REJECTED):
        raise ValidationError(f"Data request is already closed ({data_request.status}).")

    now = timezone.now()
    data_request.status = new_status
    if new_status in (DataRequest.Status.COMPLETED, DataRequest.Status.REJECTED):
        data_request.resolved_at = now
    data_request.full_clean()
    data_request.save()

    anonymized = False
    visitor = data_request.visitor
    if (
        new_status == DataRequest.Status.COMPLETED
        and data_request.request_type
        in (DataRequest.RequestType.DELETION, DataRequest.RequestType.CONSENT_WITHDRAWAL)
    ):
        old_photo_path = visitor.photo_path
        old_pdf_path = visitor.pdf_document_path
        Consent.objects.filter(visitor=visitor, withdrawn_at__isnull=True).update(
            withdrawn_at=now
        )
        visitor.full_name = "Anonymized Visitor"
        visitor.email = ""
        visitor.phone = ""
        visitor.organization = ""
        visitor.host_name = "Redacted"
        visitor.linkedin_profile = ""
        visitor.github_profile = ""
        visitor.job_role = ""
        visitor.current_designation = ""
        visitor.current_professional_position = ""
        visitor.professional_experience = ""
        visitor.major_achievements = ""
        visitor.skills_specializations = ""
        visitor.projects_contributions = ""
        visitor.educational_qualification = ""
        visitor.awards_certifications = ""
        visitor.pdf_document_path = ""
        visitor.pdf_document_name = ""
        visitor.pdf_page_count = 0
        visitor.extracted_profile_data = {}
        visitor.ai_extraction_approved = False
        visitor.ai_extraction_approved_at = None
        visitor.ai_extraction_approved_by = None
        visitor.field_sources = {}
        visitor.photo_path = ""
        visitor.photo_consent = False
        visitor.data_processing_consent = False
        visitor.status = Visitor.Status.ANONYMIZED
        visitor.full_clean()
        visitor.save()
        if old_photo_path:
            delete_stored_photo_file(old_photo_path)
        if old_pdf_path:
            delete_stored_pdf_file(old_pdf_path)
        anonymized = True

        record_privacy_audit(
            action="VISITOR_ANONYMIZED",
            entity_type="Visitor",
            entity_id=str(visitor.id),
            actor=actor,
            ip_address=ip_address,
            metadata={"data_request_id": str(data_request.id)},
        )

    record_privacy_audit(
        action="DATA_REQUEST_RESOLVED",
        entity_type="DataRequest",
        entity_id=str(data_request.id),
        actor=actor,
        ip_address=ip_address,
        metadata={
            "visitor_id": str(visitor.id),
            "new_status": new_status,
            "anonymized": anonymized,
            "resolution_note": (resolution_note or "").strip(),
        },
    )
    return data_request
