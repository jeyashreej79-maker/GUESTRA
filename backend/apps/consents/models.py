import uuid

from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import F, Q
from django.utils import timezone


class Consent(models.Model):
    """Explicit consent audit trail captured prior to storing/processing guest data."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    visitor = models.ForeignKey(
        "visitors.Visitor",
        on_delete=models.CASCADE,
        related_name="consents",
    )
    data_processing_consent = models.BooleanField(default=False)
    voice_processing_consent = models.BooleanField(default=False)
    photo_consent = models.BooleanField(default=False)
    consent_text_version = models.CharField(max_length=50)
    consent_timestamp = models.DateTimeField(default=timezone.now)
    withdrawn_at = models.DateTimeField(null=True, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        ordering = ["-consent_timestamp"]
        indexes = [
            models.Index(
                fields=["visitor", "consent_timestamp"],
                name="consent_visitor_ts_idx",
            ),
            models.Index(fields=["consent_text_version"], name="consent_version_idx"),
            models.Index(fields=["withdrawn_at"], name="consent_withdrawn_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(withdrawn_at__isnull=True)
                | Q(withdrawn_at__gte=F("consent_timestamp")),
                name="consent_withdrawn_after_timestamp",
            ),
        ]

    def clean(self):
        super().clean()
        if not self.consent_text_version or not self.consent_text_version.strip():
            raise ValidationError(
                {"consent_text_version": "Consent text version is required."}
            )
        if not self.withdrawn_at and not self.data_processing_consent:
            raise ValidationError(
                {
                    "data_processing_consent": (
                        "Active consent records must include explicit data processing consent."
                    )
                }
            )
        if self.withdrawn_at and self.consent_timestamp and self.withdrawn_at < self.consent_timestamp:
            raise ValidationError(
                {"withdrawn_at": "Withdrawal timestamp cannot precede consent timestamp."}
            )

    def __str__(self):
        return f"Consent {self.consent_text_version} for Visitor {self.visitor_id}"


class DataRequest(models.Model):
    """Tracks guest data correction, deletion, access, or consent withdrawal requests."""

    class RequestType(models.TextChoices):
        CORRECTION = "CORRECTION", "Data Correction"
        DELETION = "DELETION", "Data Deletion"
        ACCESS_EXPORT = "ACCESS_EXPORT", "Data Access Export"
        CONSENT_WITHDRAWAL = "CONSENT_WITHDRAWAL", "Consent Withdrawal"

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        IN_REVIEW = "IN_REVIEW", "In Review"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"
        COMPLETED = "COMPLETED", "Completed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    visitor = models.ForeignKey(
        "visitors.Visitor",
        on_delete=models.CASCADE,
        related_name="data_requests",
    )
    request_type = models.CharField(
        max_length=30,
        choices=RequestType.choices,
    )
    reason = models.TextField()
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["visitor", "status"], name="datareq_visitor_status_idx"),
            models.Index(fields=["request_type"], name="datareq_type_idx"),
            models.Index(fields=["status"], name="datareq_status_idx"),
            models.Index(fields=["created_at"], name="datareq_created_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(resolved_at__isnull=True)
                | Q(resolved_at__gte=F("created_at")),
                name="datarequest_resolved_after_created",
            ),
        ]

    def clean(self):
        super().clean()
        if not self.reason or not self.reason.strip():
            raise ValidationError({"reason": "Request reason cannot be blank."})
        if self.status in (self.Status.COMPLETED, self.Status.REJECTED) and not self.resolved_at:
            raise ValidationError(
                {"resolved_at": "Resolved timestamp is required when closing a request."}
            )
        if self.resolved_at and self.created_at and self.resolved_at < self.created_at:
            raise ValidationError(
                {"resolved_at": "Resolved timestamp cannot be earlier than creation time."}
            )

    def __str__(self):
        return f"{self.request_type} ({self.status}) - Visitor {self.visitor_id}"
