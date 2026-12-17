"""Domain services for guest registration, duplicate detection, and consented photo storage."""

from ipaddress import ip_address as parse_ip_address
from pathlib import Path
import re
import uuid

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.auditlogs.models import AuditLog
from apps.consents.models import Consent
from apps.visits.models import Visit

from .models import Visitor
from .pdf_services import promote_temporary_pdf_to_visitor, save_visitor_pdf_bytes, validate_and_inspect_pdf

DEFAULT_CONSENT_TEXT_VERSION = "v1.0"
PDF_PROFILE_TEXT_FIELDS = (
    "linkedin_profile",
    "github_profile",
    "job_role",
    "current_designation",
    "current_professional_position",
    "professional_experience",
    "major_achievements",
    "skills_specializations",
    "projects_contributions",
    "educational_qualification",
    "awards_certifications",
)
TRACKED_SOURCE_FIELDS = (
    "full_name",
    "email",
    "phone",
    "organization",
    "host_name",
    "purpose",
    "follow_up_notes",
    *PDF_PROFILE_TEXT_FIELDS,
)
ALLOWED_PHOTO_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def extract_client_ip(request) -> str | None:
    """Extract and validate client IP address from request metadata."""
    forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR", "")
    raw_ip = (
        forwarded_for.split(",")[0].strip()
        if forwarded_for
        else request.META.get("REMOTE_ADDR")
    )
    if not raw_ip:
        return None
    try:
        return str(parse_ip_address(raw_ip))
    except ValueError:
        return None


def normalize_phone_digits(phone: str) -> str:
    """Return digits-only representation of a phone string for comparison."""
    return re.sub(r"\D", "", phone or "")


def save_consented_photo(uploaded_file) -> str:
    """Store a consented visitor photo under protected MEDIA_ROOT using a random UUID name."""
    ext = Path(uploaded_file.name).suffix.lower()
    if ext not in ALLOWED_PHOTO_EXTENSIONS:
        ext = ".jpg"
    relative_path = f"visitor_photos/{uuid.uuid4()}{ext}"
    storage = FileSystemStorage(location=settings.MEDIA_ROOT)
    return storage.save(relative_path, uploaded_file)


def build_field_sources(
    *,
    data: dict,
    default_source: str,
    explicit_sources: dict | None = None,
) -> dict[str, str]:
    """Record the origin source for every non-empty provided registration field."""
    explicit_sources = explicit_sources or {}
    sources: dict[str, str] = {}
    for field in TRACKED_SOURCE_FIELDS:
        value = data.get(field)
        if isinstance(value, str) and value.strip():
            sources[field] = explicit_sources.get(field, default_source)
    return sources


def find_possible_duplicates(
    *,
    full_name: str = "",
    email: str = "",
    phone: str = "",
    organization: str = "",
    exclude_visitor_id=None,
) -> list[dict]:
    """
    Detect possible existing non-anonymized visitors by email, phone digits, or full name.
    Never merges profiles automatically.
    """
    norm_name = (full_name or "").strip()
    norm_email = (email or "").strip().lower()
    norm_phone_digits = normalize_phone_digits(phone)
    norm_org = (organization or "").strip().lower()

    if not any([norm_name, norm_email, norm_phone_digits]):
        return []

    base_qs = Visitor.objects.exclude(status=Visitor.Status.ANONYMIZED)
    if exclude_visitor_id:
        base_qs = base_qs.exclude(id=exclude_visitor_id)

    filters = Q()
    if norm_email:
        filters |= Q(email__iexact=norm_email)
    if norm_name:
        filters |= Q(full_name__iexact=norm_name)
    if len(norm_phone_digits) >= 7:
        # Narrow down candidates with non-empty phone numbers and match digits accurately in Python.
        filters |= ~Q(phone="")

    candidates = base_qs.filter(filters).order_by("-created_at")[:100]
    matches = []

    for candidate in candidates:
        reasons = []
        if norm_email and candidate.email.strip().lower() == norm_email:
            reasons.append("email")
        if (
            len(norm_phone_digits) >= 7
            and normalize_phone_digits(candidate.phone) == norm_phone_digits
        ):
            reasons.append("phone")
        if norm_name and candidate.full_name.strip().lower() == norm_name.lower():
            if norm_org and candidate.organization.strip().lower() == norm_org:
                reasons.append("full_name_and_organization")
            else:
                reasons.append("full_name")

        if reasons:
            matches.append(
                {
                    "visitor_id": str(candidate.id),
                    "full_name": candidate.full_name,
                    "organization": candidate.organization,
                    "status": candidate.status,
                    "match_reasons": sorted(reasons),
                    "created_at": candidate.created_at,
                }
            )

    return matches


def record_visitor_audit(
    *,
    action: str,
    visitor: Visitor,
    actor=None,
    ip_address: str | None = None,
    metadata: dict | None = None,
) -> AuditLog:
    """Create an immutable AuditLog record for visitor lifecycle actions."""
    audit_user = actor if (actor and getattr(actor, "is_authenticated", False)) else None
    entry = AuditLog(
        user=audit_user,
        action=action,
        entity_type="Visitor",
        entity_id=str(visitor.id),
        metadata=metadata or {},
        ip_address=ip_address,
    )
    entry.full_clean()
    entry.save()
    return entry


@transaction.atomic
def register_guest(
    *,
    validated_data: dict,
    actor=None,
    ip_address: str | None = None,
) -> dict:
    """
    Create a new Visitor, Consent, PENDING Visit, and AuditLog atomically.
    Detects possible duplicates without merging existing profiles.
    """
    duplicates = find_possible_duplicates(
        full_name=validated_data.get("full_name", ""),
        email=validated_data.get("email", ""),
        phone=validated_data.get("phone", ""),
        organization=validated_data.get("organization", ""),
    )

    photo_consent = bool(validated_data.get("photo_consent", False))
    photo_file = validated_data.get("photo")
    photo_path = validated_data.get("photo_path", "").strip()
    if photo_consent and photo_file is not None:
        photo_path = save_consented_photo(photo_file)

    pdf_meta = {
        "pdf_document_path": (validated_data.get("pdf_document_path") or "").strip(),
        "pdf_document_name": (validated_data.get("pdf_document_name") or "").strip(),
        "pdf_page_count": int(validated_data.get("pdf_page_count") or 0),
    }
    uploaded_pdf = validated_data.get("pdf_document")
    temp_pdf_id = validated_data.get("temporary_pdf_id")
    temp_pdf_token = (validated_data.get("temporary_pdf_token") or "").strip()
    if uploaded_pdf is not None:
        inspected_pdf = validate_and_inspect_pdf(uploaded_pdf)
        pdf_meta = {
            "pdf_document_path": save_visitor_pdf_bytes(inspected_pdf["pdf_bytes"]),
            "pdf_document_name": inspected_pdf["filename"],
            "pdf_page_count": inspected_pdf["page_count"],
        }
    elif temp_pdf_id and temp_pdf_token:
        promoted = promote_temporary_pdf_to_visitor(
            temp_id=str(temp_pdf_id),
            temp_token=temp_pdf_token,
        )
        if promoted:
            pdf_meta = promoted

    profile_source = validated_data.get(
        "profile_source", Visitor.ProfileSource.GUEST_TYPED
    )
    field_sources = build_field_sources(
        data=validated_data,
        default_source=profile_source,
        explicit_sources=validated_data.get("field_sources"),
    )

    ai_extraction_approved = bool(validated_data.get("ai_extraction_approved", False))
    approver = (
        actor
        if (ai_extraction_approved and actor and getattr(actor, "is_authenticated", False))
        else None
    )

    extracted_snapshot = validated_data.get("extracted_profile_data") or {}
    if not isinstance(extracted_snapshot, dict):
        extracted_snapshot = {}

    visitor = Visitor(
        full_name=validated_data["full_name"].strip(),
        email=validated_data.get("email", "").strip().lower(),
        phone=validated_data.get("phone", "").strip(),
        organization=validated_data.get("organization", "").strip(),
        host_name=validated_data["host_name"].strip(),
        linkedin_profile=(validated_data.get("linkedin_profile") or "").strip(),
        github_profile=(validated_data.get("github_profile") or "").strip(),
        job_role=(validated_data.get("job_role") or "").strip(),
        current_designation=(validated_data.get("current_designation") or "").strip(),
        current_professional_position=(
            validated_data.get("current_professional_position") or ""
        ).strip(),
        professional_experience=(validated_data.get("professional_experience") or "").strip(),
        major_achievements=(validated_data.get("major_achievements") or "").strip(),
        skills_specializations=(validated_data.get("skills_specializations") or "").strip(),
        projects_contributions=(validated_data.get("projects_contributions") or "").strip(),
        educational_qualification=(
            validated_data.get("educational_qualification") or ""
        ).strip(),
        awards_certifications=(validated_data.get("awards_certifications") or "").strip(),
        pdf_document_path=pdf_meta["pdf_document_path"],
        pdf_document_name=pdf_meta["pdf_document_name"],
        pdf_page_count=pdf_meta["pdf_page_count"],
        extracted_profile_data=extracted_snapshot,
        ai_extraction_approved=ai_extraction_approved,
        ai_extraction_approved_at=timezone.now() if ai_extraction_approved else None,
        ai_extraction_approved_by=approver,
        profile_source=profile_source,
        field_sources=field_sources,
        photo_path=photo_path if photo_consent else "",
        photo_consent=photo_consent,
        data_processing_consent=True,
        status=Visitor.Status.ACTIVE,
    )
    visitor.full_clean()
    visitor.save()

    consent = Consent(
        visitor=visitor,
        data_processing_consent=True,
        voice_processing_consent=bool(
            validated_data.get("voice_processing_consent", False)
        ),
        photo_consent=photo_consent,
        consent_text_version=(
            validated_data.get("consent_text_version", "").strip()
            or DEFAULT_CONSENT_TEXT_VERSION
        ),
        consent_timestamp=timezone.now(),
        ip_address=ip_address,
    )
    consent.full_clean()
    consent.save()

    welcome_speech_text = (validated_data.get("welcome_speech_text") or "").strip()
    welcome_speech_approved = bool(
        validated_data.get("welcome_speech_approved", False) and welcome_speech_text
    )
    audio_preferences = validated_data.get("audio_preferences") or {}
    if not isinstance(audio_preferences, dict):
        audio_preferences = {}

    visit = Visit(
        visitor=visitor,
        purpose=validated_data["purpose"].strip(),
        purpose_category=validated_data.get(
            "purpose_category", Visit.PurposeCategory.OTHER
        ),
        follow_up_notes=validated_data.get("follow_up_notes", "").strip(),
        ai_summary=validated_data.get("ai_summary", "").strip(),
        scheduled_date=validated_data.get("scheduled_date"),
        scheduled_time=validated_data.get("scheduled_time"),
        welcome_speech_text=welcome_speech_text,
        welcome_speech_approved=welcome_speech_approved,
        audio_preferences=audio_preferences,
        status=Visit.Status.PENDING,
    )
    visit.full_clean()
    visit.save()

    record_visitor_audit(
        action="VISITOR_REGISTERED",
        visitor=visitor,
        actor=actor,
        ip_address=ip_address,
        metadata={
            "visit_id": str(visit.id),
            "visit_status": visit.status,
            "profile_source": visitor.profile_source,
            "field_sources": visitor.field_sources,
            "consent_text_version": consent.consent_text_version,
            "voice_processing_consent": consent.voice_processing_consent,
            "photo_consent": consent.photo_consent,
            "duplicate_count": len(duplicates),
        },
    )

    return {
        "visitor": visitor,
        "visit": visit,
        "consent": consent,
        "possible_duplicates": duplicates,
    }
