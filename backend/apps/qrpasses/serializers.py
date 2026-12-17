"""Serializers for QR pass issuance, listing, verification, and security gate operations."""

from django.utils import timezone
from rest_framework import serializers

from .models import QRPass


class QRPassSummarySerializer(serializers.ModelSerializer):
    """Read serializer for QR passes that masks the raw signed token."""

    visitor_name = serializers.CharField(source="visitor.full_name", read_only=True)
    visitor_organization = serializers.CharField(source="visitor.organization", read_only=True)
    host_name = serializers.CharField(source="visitor.host_name", read_only=True)
    visit_status = serializers.CharField(source="visit.status", read_only=True)
    visit_purpose = serializers.CharField(source="visit.purpose", read_only=True)
    check_in_time = serializers.DateTimeField(source="visit.check_in_time", read_only=True)
    check_out_time = serializers.DateTimeField(source="visit.check_out_time", read_only=True)
    is_expired = serializers.SerializerMethodField()
    token_preview = serializers.SerializerMethodField()

    class Meta:
        model = QRPass
        fields = (
            "id",
            "visitor",
            "visitor_name",
            "visitor_organization",
            "host_name",
            "visit",
            "visit_status",
            "visit_purpose",
            "check_in_time",
            "check_out_time",
            "issued_at",
            "expires_at",
            "is_used",
            "is_expired",
            "token_preview",
        )
        read_only_fields = fields

    def get_is_expired(self, obj: QRPass) -> bool:
        return obj.expires_at <= timezone.now()

    def get_token_preview(self, obj: QRPass) -> str:
        token = obj.secure_token or ""
        return f"...{token[-8:]}" if len(token) > 8 else "..."


class QRPassGenerateSerializer(serializers.Serializer):
    """Validates parameters for generating a QR pass for an approved visit."""

    expires_hours = serializers.IntegerField(required=False, default=12, min_value=1, max_value=168)


class QRPassIssueSerializer(serializers.Serializer):
    """Validates input for issuing a QR pass for an approved visit."""

    visit_id = serializers.UUIDField(required=True)
    expires_hours = serializers.IntegerField(
        required=False,
        default=12,
        min_value=1,
        max_value=168,
    )


class QRPassVerifySerializer(serializers.Serializer):
    """Validates input for scanning/verifying a QR pass token."""

    token = serializers.CharField(required=True, allow_blank=False, trim_whitespace=True)
    consume_checkin = serializers.BooleanField(required=False, default=False)


class SecurityCheckInSerializer(serializers.Serializer):
    """Validates input for security check-in via QR token or approved visit_id."""

    token = serializers.CharField(required=False, allow_blank=True, default="", trim_whitespace=True)
    visit_id = serializers.UUIDField(required=False, allow_null=True, default=None)

    def validate(self, attrs):
        if not attrs.get("token") and not attrs.get("visit_id"):
            raise serializers.ValidationError("Provide either 'token' or 'visit_id' to check in.")
        return attrs


class SecurityCheckOutSerializer(serializers.Serializer):
    """Validates input for security check-out."""

    visit_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    token = serializers.CharField(required=False, allow_blank=True, default="", trim_whitespace=True)
    follow_up_notes = serializers.CharField(required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if not attrs.get("visit_id") and not attrs.get("token"):
            raise serializers.ValidationError("Provide 'visit_id' to check out.")
        return attrs
