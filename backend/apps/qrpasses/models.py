import uuid

from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import F, Q
from django.utils import timezone


class QRPass(models.Model):
    """Secure visitor QR pass bound to a visitor and a specific visit."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    visitor = models.ForeignKey(
        "visitors.Visitor",
        on_delete=models.CASCADE,
        related_name="qr_passes",
    )
    visit = models.ForeignKey(
        "visits.Visit",
        on_delete=models.CASCADE,
        related_name="qr_passes",
    )
    secure_token = models.CharField(max_length=255, unique=True)
    issued_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    is_used = models.BooleanField(default=False)

    class Meta:
        ordering = ["-issued_at"]
        verbose_name = "QR Pass"
        verbose_name_plural = "QR Passes"
        indexes = [
            models.Index(fields=["secure_token"], name="qrpass_token_idx"),
            models.Index(fields=["visitor", "is_used"], name="qrpass_visitor_used_idx"),
            models.Index(fields=["expires_at"], name="qrpass_expires_idx"),
            models.Index(fields=["issued_at"], name="qrpass_issued_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(expires_at__gt=F("issued_at")),
                name="qrpass_expires_after_issued",
            ),
        ]

    def clean(self):
        super().clean()
        if not self.secure_token or not self.secure_token.strip():
            raise ValidationError({"secure_token": "Secure token cannot be blank."})
        if self.issued_at and self.expires_at and self.expires_at <= self.issued_at:
            raise ValidationError(
                {"expires_at": "Expiration timestamp must be strictly after issuance."}
            )
        if self.visit_id and self.visitor_id and self.visit.visitor_id != self.visitor_id:
            raise ValidationError(
                {"visit": "QRPass visitor must match the visitor associated with the visit."}
            )

    def __str__(self):
        # Never expose secure_token in string representations or logs.
        return f"QRPass {self.id} (used={self.is_used})"
