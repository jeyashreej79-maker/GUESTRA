"""Serializers for guest registration, profile retrieval/updates, and duplicate checks."""

from django.core.exceptions import ValidationError as DjangoValidationError
from PIL import Image, UnidentifiedImageError
from rest_framework import serializers

from apps.consents.models import Consent
from apps.visits.models import Visit

from .models import Visitor, phone_validator
from .services import (
    ALLOWED_PHOTO_EXTENSIONS,
    DEFAULT_CONSENT_TEXT_VERSION,
    TRACKED_SOURCE_FIELDS,
    save_consented_photo,
)

MAX_PHOTO_BYTES = 5 * 1024 * 1024  # 5 MB


ALLOWED_PIL_FORMATS = {"JPEG", "PNG", "WEBP"}


def _validate_photo_upload(photo_file):
    if photo_file.size > MAX_PHOTO_BYTES:
        raise serializers.ValidationError("Photo file size must not exceed 5 MB.")
    name_lower = (photo_file.name or "").lower()
    if not any(name_lower.endswith(ext) for ext in ALLOWED_PHOTO_EXTENSIONS):
        raise serializers.ValidationError(
            "Unsupported photo format. Allowed formats: .jpg, .jpeg, .png, .webp."
        )
    try:
        photo_file.seek(0)
        with Image.open(photo_file) as img:
            img.verify()
            if img.format not in ALLOWED_PIL_FORMATS:
                raise serializers.ValidationError(
                    "Invalid image content. Only JPEG, PNG, and WEBP images are permitted."
                )
        photo_file.seek(0)
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        raise serializers.ValidationError(
            "Uploaded file is not a valid image."
        ) from exc


def _validate_field_sources_dict(value):
    if not isinstance(value, dict):
        raise serializers.ValidationError("field_sources must be an object mapping field names to sources.")
    invalid_keys = set(value.keys()) - set(TRACKED_SOURCE_FIELDS)
    if invalid_keys:
        raise serializers.ValidationError(
            f"Unsupported field_sources keys: {', '.join(sorted(invalid_keys))}."
        )
    invalid_values = [
        src for src in value.values() if src not in Visitor.ProfileSource.values
    ]
    if invalid_values:
        raise serializers.ValidationError(
            f"Invalid source value(s): {', '.join(sorted(set(invalid_values)))}."
        )
    return value


class VisitorRegistrationSerializer(serializers.Serializer):
    """Validates guest registration input, consent gates, and per-field sources."""

    full_name = serializers.CharField(max_length=200, required=True, allow_blank=False)
    email = serializers.EmailField(required=False, allow_blank=True, default="")
    phone = serializers.CharField(
        max_length=32,
        required=False,
        allow_blank=True,
        default="",
        validators=[phone_validator],
    )
    organization = serializers.CharField(
        max_length=200, required=False, allow_blank=True, default=""
    )
    host_name = serializers.CharField(max_length=200, required=True, allow_blank=False)
    purpose = serializers.CharField(required=True, allow_blank=False)
    purpose_category = serializers.ChoiceField(
        choices=Visit.PurposeCategory.choices,
        required=False,
        default=Visit.PurposeCategory.OTHER,
    )
    follow_up_notes = serializers.CharField(
        required=False, allow_blank=True, default=""
    )
    ai_summary = serializers.CharField(required=False, allow_blank=True, default="")
    scheduled_date = serializers.DateField(required=False, allow_null=True, default=None)
    scheduled_time = serializers.TimeField(required=False, allow_null=True, default=None)

    linkedin_profile = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")
    github_profile = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")
    job_role = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    current_designation = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    current_professional_position = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    professional_experience = serializers.CharField(required=False, allow_blank=True, default="")
    major_achievements = serializers.CharField(required=False, allow_blank=True, default="")
    skills_specializations = serializers.CharField(required=False, allow_blank=True, default="")
    projects_contributions = serializers.CharField(required=False, allow_blank=True, default="")
    educational_qualification = serializers.CharField(required=False, allow_blank=True, default="")
    awards_certifications = serializers.CharField(required=False, allow_blank=True, default="")
    pdf_document = serializers.FileField(required=False, allow_null=True, write_only=True)
    temporary_pdf_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    temporary_pdf_token = serializers.CharField(max_length=256, required=False, allow_blank=True, default="")
    pdf_document_name = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    pdf_page_count = serializers.IntegerField(required=False, min_value=0, default=0)
    extracted_profile_data = serializers.JSONField(required=False, default=dict)
    ai_extraction_approved = serializers.BooleanField(required=False, default=False)
    welcome_speech_text = serializers.CharField(required=False, allow_blank=True, default="")
    welcome_speech_approved = serializers.BooleanField(required=False, default=False)
    audio_preferences = serializers.JSONField(required=False, default=dict)

    profile_source = serializers.ChoiceField(
        choices=Visitor.ProfileSource.choices,
        required=False,
        default=Visitor.ProfileSource.GUEST_TYPED,
    )
    field_sources = serializers.DictField(
        child=serializers.ChoiceField(choices=Visitor.ProfileSource.choices),
        required=False,
        default=dict,
    )

    data_processing_consent = serializers.BooleanField(required=True)
    voice_processing_consent = serializers.BooleanField(required=False, default=False)
    voice_data_processed = serializers.BooleanField(required=False, default=False)
    photo_consent = serializers.BooleanField(required=False, default=False)
    photo = serializers.ImageField(required=False, allow_null=True, write_only=True)
    photo_path = serializers.CharField(
        max_length=500, required=False, allow_blank=True, default=""
    )
    consent_text_version = serializers.CharField(
        max_length=50,
        required=False,
        allow_blank=False,
        default=DEFAULT_CONSENT_TEXT_VERSION,
    )

    def validate_full_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Full name is required.")
        return cleaned

    def validate_host_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Host name is required.")
        return cleaned

    def validate_purpose(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Visit purpose is required.")
        return cleaned

    def validate_field_sources(self, value):
        return _validate_field_sources_dict(value)

    def validate_photo(self, value):
        if value is not None:
            _validate_photo_upload(value)
        return value

    def validate(self, attrs):
        email = (attrs.get("email") or "").strip()
        phone = (attrs.get("phone") or "").strip()
        if not email and not phone:
            raise serializers.ValidationError(
                {"contact": "Either phone or email must be provided."}
            )

        if not attrs.get("data_processing_consent", False):
            raise serializers.ValidationError(
                {
                    "data_processing_consent": (
                        "Explicit data-processing consent is mandatory before storing visitor details."
                    )
                }
            )

        profile_source = attrs.get("profile_source", Visitor.ProfileSource.GUEST_TYPED)
        field_sources = attrs.get("field_sources") or {}
        voice_used = bool(attrs.get("voice_data_processed", False)) or (
            profile_source == Visitor.ProfileSource.GUEST_SPOKEN
            or Visitor.ProfileSource.GUEST_SPOKEN in field_sources.values()
        )
        if voice_used and not attrs.get("voice_processing_consent", False):
            raise serializers.ValidationError(
                {
                    "voice_processing_consent": (
                        "Voice processing consent is mandatory when voice data is processed or stored."
                    )
                }
            )

        photo_consent = bool(attrs.get("photo_consent", False))
        has_photo_upload = attrs.get("photo") is not None
        has_photo_path = bool((attrs.get("photo_path") or "").strip())
        if not photo_consent and (has_photo_upload or has_photo_path):
            raise serializers.ValidationError(
                {
                    "photo": (
                        "Photo upload is not permitted when photo_consent is false."
                    )
                }
            )

        return attrs


class VisitorDetailSerializer(serializers.ModelSerializer):
    """Read serializer for Visitor records."""

    has_pdf = serializers.SerializerMethodField()

    class Meta:
        model = Visitor
        fields = (
            "id",
            "full_name",
            "email",
            "phone",
            "organization",
            "host_name",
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
            "pdf_document_name",
            "pdf_page_count",
            "has_pdf",
            "extracted_profile_data",
            "ai_extraction_approved",
            "ai_extraction_approved_at",
            "profile_source",
            "field_sources",
            "photo_path",
            "photo_consent",
            "data_processing_consent",
            "status",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_has_pdf(self, obj: Visitor) -> bool:
        return bool(obj.pdf_document_path)


class VisitorUpdateSerializer(serializers.ModelSerializer):
    """Serializer for partial updates to Visitor profiles with consent & role safeguards."""

    photo = serializers.ImageField(required=False, allow_null=True, write_only=True)

    class Meta:
        model = Visitor
        fields = (
            "full_name",
            "email",
            "phone",
            "organization",
            "host_name",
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
            "ai_extraction_approved",
            "profile_source",
            "field_sources",
            "photo",
            "photo_path",
            "photo_consent",
            "status",
        )

    def validate_field_sources(self, value):
        return _validate_field_sources_dict(value)

    def validate_photo(self, value):
        if value is not None:
            _validate_photo_upload(value)
        return value

    def validate(self, attrs):
        instance: Visitor = self.instance
        next_email = attrs.get("email", instance.email).strip()
        next_phone = attrs.get("phone", instance.phone).strip()
        next_status = attrs.get("status", instance.status)

        if next_status != Visitor.Status.ANONYMIZED and not next_email and not next_phone:
            raise serializers.ValidationError(
                {"contact": "Either phone or email must be provided."}
            )

        next_photo_consent = attrs.get("photo_consent", instance.photo_consent)
        has_photo_upload = attrs.get("photo") is not None
        next_photo_path = attrs.get("photo_path", instance.photo_path).strip()

        if not next_photo_consent and (has_photo_upload or (next_photo_path and "photo_path" in attrs)):
            raise serializers.ValidationError(
                {"photo": "Photo upload is not permitted when photo_consent is false."}
            )

        return attrs

    def update(self, instance: Visitor, validated_data: dict) -> Visitor:
        photo_file = validated_data.pop("photo", None)
        if photo_file is not None:
            validated_data["photo_path"] = save_consented_photo(photo_file)

        # If photo consent is explicitly withdrawn, clear stored photo path.
        if validated_data.get("photo_consent") is False:
            validated_data["photo_path"] = ""

        # Track sources for updated fields without overwriting untouched ones.
        current_sources = dict(instance.field_sources or {})
        incoming_sources = validated_data.pop("field_sources", None)
        if incoming_sources is not None:
            current_sources.update(incoming_sources)

        default_src = validated_data.get("profile_source", instance.profile_source)
        for field in ("full_name", "email", "phone", "organization", "host_name"):
            if field in validated_data:
                val = validated_data[field]
                if isinstance(val, str) and val.strip():
                    if not incoming_sources or field not in incoming_sources:
                        current_sources[field] = default_src
                else:
                    current_sources.pop(field, None)

        instance.field_sources = current_sources
        for attr, value in validated_data.items():
            setattr(instance, attr, value.strip() if isinstance(value, str) else value)

        try:
            instance.full_clean()
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.message_dict) from exc

        instance.save()
        return instance


class VisitSummarySerializer(serializers.ModelSerializer):
    """Minimal Visit representation returned upon guest registration."""

    class Meta:
        model = Visit
        fields = (
            "id",
            "purpose",
            "purpose_category",
            "follow_up_notes",
            "scheduled_date",
            "scheduled_time",
            "welcome_speech_text",
            "welcome_speech_approved",
            "audio_preferences",
            "arrival_confirmed",
            "welcome_played_at",
            "status",
            "created_at",
        )
        read_only_fields = fields


class ConsentSummarySerializer(serializers.ModelSerializer):
    """Consent snapshot returned upon guest registration."""

    class Meta:
        model = Consent
        fields = (
            "id",
            "data_processing_consent",
            "voice_processing_consent",
            "photo_consent",
            "consent_text_version",
            "consent_timestamp",
        )
        read_only_fields = fields


class ConfirmImageDetailsSerializer(VisitorRegistrationSerializer):
    """Validates explicit guest confirmation before storing Gemini camera/OCR details."""

    guest_confirmed = serializers.BooleanField(required=True)
    photo_processing_consent = serializers.BooleanField(required=False, default=False)
    document_processing_consent = serializers.BooleanField(required=False, default=False)
    photo_storage_consent = serializers.BooleanField(required=False, default=False)
    temporary_image_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    temporary_image_token = serializers.CharField(
        required=False, allow_blank=True, default=""
    )

    def validate(self, attrs):
        if not attrs.get("guest_confirmed", False):
            raise serializers.ValidationError(
                {
                    "guest_confirmed": (
                        "Guest confirmation is required before storing image-extracted details."
                    )
                }
            )
        # Only store photo_consent=True when separate photo storage consent is granted.
        if attrs.get("photo_storage_consent", False):
            attrs["photo_consent"] = True
        return super().validate(attrs)
