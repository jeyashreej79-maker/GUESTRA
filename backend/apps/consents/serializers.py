"""Serializers for consent recording, consent history, withdrawal, and data requests."""

from rest_framework import serializers

from .models import Consent, DataRequest


class ConsentRecordSerializer(serializers.ModelSerializer):
    """Read serializer for consent history records."""

    visitor_id = serializers.UUIDField(source="visitor.id", read_only=True)
    is_active = serializers.SerializerMethodField()

    class Meta:
        model = Consent
        fields = (
            "id",
            "visitor_id",
            "data_processing_consent",
            "voice_processing_consent",
            "photo_consent",
            "consent_text_version",
            "consent_timestamp",
            "withdrawn_at",
            "is_active",
            "ip_address",
        )
        read_only_fields = fields

    def get_is_active(self, obj: Consent) -> bool:
        return obj.withdrawn_at is None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get("request")
        is_staff = bool(request and request.user and request.user.is_authenticated)
        if not is_staff:
            data.pop("ip_address", None)
        return data


class ConsentCreateSerializer(serializers.Serializer):
    """Validates explicit, separate consent flags before saving consent or gated media."""

    visitor_id = serializers.UUIDField(required=True)
    data_processing_consent = serializers.BooleanField(required=True)
    voice_processing_consent = serializers.BooleanField(required=False, default=False)
    photo_consent = serializers.BooleanField(required=False, default=False)
    voice_recording_requested = serializers.BooleanField(required=False, default=False)
    photo_capture_requested = serializers.BooleanField(required=False, default=False)
    consent_text_version = serializers.CharField(
        max_length=50,
        required=False,
        allow_blank=False,
        default="v1.0",
    )

    def validate(self, attrs):
        if not attrs.get("data_processing_consent", False):
            raise serializers.ValidationError(
                {
                    "data_processing_consent": (
                        "Explicit data-processing consent is required before storing visitor data."
                    )
                }
            )
        if attrs.get("voice_recording_requested") and not attrs.get(
            "voice_processing_consent", False
        ):
            raise serializers.ValidationError(
                {
                    "voice_processing_consent": (
                        "Voice recording is blocked unless explicit voice-processing consent exists."
                    )
                }
            )
        if attrs.get("photo_capture_requested") and not attrs.get("photo_consent", False):
            raise serializers.ValidationError(
                {
                    "photo_consent": (
                        "Photo capture is blocked when photo consent is false."
                    )
                }
            )
        return attrs


class ConsentWithdrawSerializer(serializers.Serializer):
    """Validates consent withdrawal request payload."""

    consent_types = serializers.ListField(
        child=serializers.ChoiceField(
            choices=("data_processing", "voice_processing", "photo", "all")
        ),
        required=False,
        allow_empty=False,
    )
    consent_type = serializers.ChoiceField(
        choices=("data_processing", "voice_processing", "photo", "all"),
        required=False,
    )
    reason = serializers.CharField(required=False, allow_blank=True, default="")

    def validate(self, attrs):
        types = list(attrs.get("consent_types") or [])
        single = attrs.get("consent_type")
        if single:
            types.append(single)
        if not types:
            raise serializers.ValidationError(
                {"consent_types": "Specify at least one consent type to withdraw."}
            )
        attrs["resolved_types"] = types
        return attrs


class DataRequestSerializer(serializers.ModelSerializer):
    """Read serializer for DataRequest records."""

    visitor_id = serializers.UUIDField(source="visitor.id", read_only=True)
    visitor_name = serializers.SerializerMethodField()
    visitor_status = serializers.CharField(source="visitor.status", read_only=True)

    class Meta:
        model = DataRequest
        fields = (
            "id",
            "visitor_id",
            "visitor_name",
            "visitor_status",
            "request_type",
            "reason",
            "status",
            "created_at",
            "resolved_at",
        )
        read_only_fields = fields

    def get_visitor_name(self, obj: DataRequest) -> str:
        request = self.context.get("request")
        is_staff = bool(request and request.user and request.user.is_authenticated)
        return obj.visitor.full_name if is_staff else ""


class DataRequestCreateSerializer(serializers.Serializer):
    """Validates creation of a guest data correction, deletion, export, or withdrawal request."""

    visitor_id = serializers.UUIDField(required=True)
    request_type = serializers.ChoiceField(choices=DataRequest.RequestType.choices, required=True)
    reason = serializers.CharField(required=True, allow_blank=False, max_length=2000)

    def validate_reason(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Please provide a reason for your data request.")
        return cleaned


class DataRequestResolveSerializer(serializers.Serializer):
    """Validates admin resolution transitions for a DataRequest."""

    status = serializers.ChoiceField(
        choices=(
            DataRequest.Status.IN_REVIEW,
            DataRequest.Status.APPROVED,
            DataRequest.Status.REJECTED,
            DataRequest.Status.COMPLETED,
        ),
        required=True,
    )
    resolution_note = serializers.CharField(required=False, allow_blank=True, default="")


class PhotoConsentSerializer(serializers.Serializer):
    """Validates explicit, unchecked-by-default photo/OCR/storage consent capture."""

    visitor_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    photo_processing_consent = serializers.BooleanField(required=True)
    document_processing_consent = serializers.BooleanField(required=False, default=False)
    photo_storage_consent = serializers.BooleanField(required=False, default=False)
    consent_text_version = serializers.CharField(
        max_length=50,
        required=False,
        allow_blank=False,
        default="v1.0-camera",
    )

    def validate(self, attrs):
        if not attrs.get("photo_processing_consent", False):
            raise serializers.ValidationError(
                {
                    "photo_processing_consent": (
                        "Explicit photo-processing consent is required before capturing or analyzing a camera image."
                    )
                }
            )
        return attrs
