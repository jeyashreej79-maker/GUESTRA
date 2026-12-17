"""Serializers for Gemini AI extraction, purpose classification, and note summarization."""

from rest_framework import serializers

from apps.visitors.models import Visitor


class ExtractVisitorDetailsSerializer(serializers.Serializer):
    """Validates guest/staff text input for structured Gemini extraction."""

    text = serializers.CharField(required=True, allow_blank=False, max_length=4000)
    language = serializers.ChoiceField(
        choices=("en", "ta"),
        required=False,
        default="en",
    )
    input_source = serializers.ChoiceField(
        choices=(
            Visitor.ProfileSource.GEMINI_EXTRACTED,
            Visitor.ProfileSource.GUEST_SPOKEN,
            Visitor.ProfileSource.GUEST_TYPED,
            Visitor.ProfileSource.STAFF_ENTERED,
        ),
        required=False,
        default=Visitor.ProfileSource.GEMINI_EXTRACTED,
    )
    voice_processing_consent = serializers.BooleanField(
        required=False,
        allow_null=True,
        default=None,
    )
    existing_fields = serializers.DictField(
        child=serializers.CharField(allow_blank=True, allow_null=True),
        required=False,
        default=dict,
    )
    existing_sources = serializers.DictField(
        child=serializers.ChoiceField(choices=Visitor.ProfileSource.choices),
        required=False,
        default=dict,
    )

    def validate_text(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Input text cannot be blank.")
        return cleaned

    def validate(self, attrs):
        if (
            attrs.get("input_source") == Visitor.ProfileSource.GUEST_SPOKEN
            and attrs.get("voice_processing_consent") is False
        ):
            raise serializers.ValidationError(
                {
                    "voice_processing_consent": (
                        "Voice processing consent is required when processing spoken input."
                    )
                }
            )
        return attrs


class ClassifyPurposeSerializer(serializers.Serializer):
    """Validates visit purpose text for category classification."""

    purpose = serializers.CharField(required=True, allow_blank=False, max_length=1000)

    def validate_purpose(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Purpose text cannot be blank.")
        return cleaned


class SummarizeNotesSerializer(serializers.Serializer):
    """Validates follow-up notes for concise summarization."""

    notes = serializers.CharField(required=True, allow_blank=False, max_length=4000)
    visit_purpose = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
        max_length=1000,
    )

    def validate_notes(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Notes text cannot be blank.")
        return cleaned


class AnalyzeVisitorImageSerializer(serializers.Serializer):
    """Validates consented camera capture image upload before Gemini Vision analysis."""

    image = serializers.ImageField(required=True)
    photo_processing_consent = serializers.BooleanField(required=True)
    document_processing_consent = serializers.BooleanField(required=False, default=False)
    photo_storage_consent = serializers.BooleanField(required=False, default=False)
    language = serializers.ChoiceField(
        choices=("en", "ta"),
        required=False,
        default="en",
    )

    def validate(self, attrs):
        if not attrs.get("photo_processing_consent", False):
            raise serializers.ValidationError(
                {
                    "photo_processing_consent": (
                        "Explicit photo-processing consent is required before analyzing a camera image."
                    )
                }
            )
        return attrs


class ProcessVisitorCaptureSerializer(serializers.Serializer):
    """Validates automatic camera capture verification upload (consent + optional QR/ID)."""

    image = serializers.ImageField(required=True)
    photo_consent = serializers.BooleanField(required=True)
    qr_token = serializers.CharField(required=False, allow_blank=True, default="", max_length=512)
    visitor_id = serializers.CharField(required=False, allow_blank=True, default="", max_length=64)
    photo_storage_consent = serializers.BooleanField(required=False, default=False)

    def validate(self, attrs):
        if not attrs.get("photo_consent", False):
            raise serializers.ValidationError(
                {
                    "photo_consent": (
                        "Explicit photo-consent is required before capture processing."
                        if False
                        else "Explicit photo consent is required before capture processing."
                    )
                }
            )
        return attrs


class ExtractPdfProfileSerializer(serializers.Serializer):
    """Validates uploaded guest PDF document for Gemini profile extraction."""

    pdf = serializers.FileField(required=True)
    language = serializers.ChoiceField(
        choices=("en", "ta"),
        required=False,
        default="en",
    )


class GenerateWelcomeSpeechSerializer(serializers.Serializer):
    """Validates admin-approved guest profile before generating personalized welcome speech."""

    approved_by_admin = serializers.BooleanField(required=True)
    language = serializers.ChoiceField(
        choices=("en", "ta"),
        required=False,
        default="en",
    )
    greeting_period = serializers.ChoiceField(
        choices=("Morning", "Afternoon", "Evening"),
        required=False,
        default="Morning",
    )
    approved_profile = serializers.DictField(
        child=serializers.CharField(allow_blank=True, allow_null=True),
        required=True,
    )

    def validate_approved_by_admin(self, value: bool) -> bool:
        if not value:
            raise serializers.ValidationError(
                "Admin approval of extracted guest details is required before generating the welcome speech."
            )
        return value


class GenerateWelcomeAudioSerializer(serializers.Serializer):
    """Validates welcome speech text & voice selection before server-side TTS synthesis."""

    text = serializers.CharField(required=True, allow_blank=False, max_length=4000)
    language = serializers.ChoiceField(
        choices=("en", "ta"),
        required=False,
        default="en",
    )
    voice = serializers.CharField(required=False, allow_blank=True, default="", max_length=120)
    approved_by_admin = serializers.BooleanField(required=False, default=True)

    def validate_text(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Welcome speech text cannot be blank.")
        return cleaned

    def validate_approved_by_admin(self, value: bool) -> bool:
        if not value:
            raise serializers.ValidationError(
                "Admin approval is required before generating welcome audio."
            )
        return value
