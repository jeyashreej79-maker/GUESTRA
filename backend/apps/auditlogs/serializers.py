"""Read-only serializer for immutable AuditLog entries."""

from rest_framework import serializers

from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    """Safe serializer exposing audit trail records with actor username/role."""

    actor_username = serializers.SerializerMethodField()
    actor_role = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = (
            "id",
            "action",
            "entity_type",
            "entity_id",
            "actor_username",
            "actor_role",
            "ip_address",
            "metadata",
            "created_at",
        )
        read_only_fields = fields

    def get_actor_username(self, obj: AuditLog) -> str:
        return obj.user.username if obj.user else "kiosk / anonymous"

    def get_actor_role(self, obj: AuditLog) -> str:
        return obj.user.role if obj.user else ""
