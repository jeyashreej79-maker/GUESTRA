import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

FORBIDDEN_METADATA_KEYS = {
    "password",
    "secret",
    "api_key",
    "gemini_api_key",
    "secure_token",
    "access_token",
    "refresh_token",
    "authorization",
    "private_key",
}


def _find_forbidden_keys(value) -> set[str]:
    """Recursively detect sensitive keys inside nested metadata structures."""
    found: set[str] = set()
    if isinstance(value, dict):
        for key, nested in value.items():
            lowered = str(key).strip().lower()
            if lowered in FORBIDDEN_METADATA_KEYS:
                found.add(lowered)
            found.update(_find_forbidden_keys(nested))
    elif isinstance(value, list):
        for item in value:
            found.update(_find_forbidden_keys(item))
    return found


class ImmutableAuditLogQuerySet(models.QuerySet):
    """Prevents bulk update or deletion of append-only AuditLog entries."""

    def update(self, **kwargs):
        raise ValidationError("AuditLog entries are immutable and cannot be bulk-updated.")

    def delete(self):
        raise ValidationError("AuditLog entries are immutable and cannot be deleted.")


class ImmutableAuditLogManager(models.Manager):
    def get_queryset(self):
        return ImmutableAuditLogQuerySet(self.model, using=self._db)


class AuditLog(models.Model):
    """Append-only security and compliance audit log."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    action = models.CharField(max_length=100)
    entity_type = models.CharField(max_length=100)
    entity_id = models.CharField(max_length=100, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = ImmutableAuditLogManager()

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["action"], name="audit_action_idx"),
            models.Index(fields=["entity_type", "entity_id"], name="audit_entity_idx"),
            models.Index(fields=["user", "created_at"], name="audit_user_created_idx"),
            models.Index(fields=["created_at"], name="audit_created_idx"),
        ]

    def clean(self):
        super().clean()
        if not self.action or not self.action.strip():
            raise ValidationError({"action": "Action cannot be blank."})
        if not self.entity_type or not self.entity_type.strip():
            raise ValidationError({"entity_type": "Entity type cannot be blank."})
        leaked = _find_forbidden_keys(self.metadata)
        if leaked:
            raise ValidationError(
                {
                    "metadata": (
                        "Sensitive keys must not be stored in audit metadata: "
                        + ", ".join(sorted(leaked))
                    )
                }
            )

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValidationError("AuditLog entries are immutable and cannot be modified.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("AuditLog entries are immutable and cannot be deleted.")

    def __str__(self):
        return f"{self.action} on {self.entity_type}:{self.entity_id}"
