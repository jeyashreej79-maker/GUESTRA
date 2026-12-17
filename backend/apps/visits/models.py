import uuid

from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import F, Q


class Visit(models.Model):
    """Represents a single laboratory visit and its approval/check-in lifecycle."""

    class PurposeCategory(models.TextChoices):
        MEETING = "MEETING", "Meeting"
        LAB_TOUR = "LAB_TOUR", "Lab Tour"
        RESEARCH_COLLABORATION = "RESEARCH_COLLABORATION", "Research Collaboration"
        DELIVERY = "DELIVERY", "Delivery"
        MAINTENANCE = "MAINTENANCE", "Maintenance"
        INTERVIEW = "INTERVIEW", "Interview"
        EVENT = "EVENT", "Event"
        OTHER = "OTHER", "Other"

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"
        CHECKED_IN = "CHECKED_IN", "Checked In"
        CHECKED_OUT = "CHECKED_OUT", "Checked Out"
        CANCELLED = "CANCELLED", "Cancelled"
        EXPIRED = "EXPIRED", "Expired"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    visitor = models.ForeignKey(
        "visitors.Visitor",
        on_delete=models.CASCADE,
        related_name="visits",
    )
    purpose = models.TextField()
    purpose_category = models.CharField(
        max_length=50,
        choices=PurposeCategory.choices,
        default=PurposeCategory.OTHER,
    )
    follow_up_notes = models.TextField(blank=True, default="")
    ai_summary = models.TextField(blank=True, default="")
    scheduled_date = models.DateField(null=True, blank=True)
    scheduled_time = models.TimeField(null=True, blank=True)
    welcome_speech_text = models.TextField(blank=True, default="")
    welcome_speech_approved = models.BooleanField(default=False)
    audio_preferences = models.JSONField(default=dict, blank=True)
    arrival_confirmed = models.BooleanField(default=False)
    welcome_announced = models.BooleanField(default=False)
    welcome_played_at = models.DateTimeField(null=True, blank=True)
    check_in_time = models.DateTimeField(null=True, blank=True)
    check_out_time = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["visitor", "status"], name="visit_visitor_status_idx"),
            models.Index(fields=["status"], name="visit_status_idx"),
            models.Index(fields=["purpose_category"], name="visit_category_idx"),
            models.Index(fields=["scheduled_date"], name="visit_scheduled_idx"),
            models.Index(fields=["created_at"], name="visit_created_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(check_out_time__isnull=True)
                | (
                    Q(check_in_time__isnull=False)
                    & Q(check_out_time__gte=F("check_in_time"))
                ),
                name="visit_checkout_after_checkin",
            ),
        ]

    def clean(self):
        super().clean()
        if not self.purpose or not self.purpose.strip():
            raise ValidationError({"purpose": "Visit purpose cannot be blank."})
        if self.check_out_time and not self.check_in_time:
            raise ValidationError(
                {"check_out_time": "Check-out time requires an existing check-in time."}
            )
        if (
            self.check_in_time
            and self.check_out_time
            and self.check_out_time < self.check_in_time
        ):
            raise ValidationError(
                {"check_out_time": "Check-out time cannot be earlier than check-in time."}
            )

    def __str__(self):
        return f"Visit {self.id} - {self.status}"
