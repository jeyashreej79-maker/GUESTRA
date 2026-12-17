import uuid

from django.contrib.auth.models import AbstractUser
from django.core.exceptions import ValidationError
from django.db import models


class User(AbstractUser):
    """Custom system user with role-based access control for GUESTRA."""

    class Role(models.TextChoices):
        ADMIN = "ADMIN", "Admin"
        SECURITY_STAFF = "SECURITY_STAFF", "Security Staff"
        LAB_STAFF = "LAB_STAFF", "Lab Staff"
        AUDITOR = "AUDITOR", "Auditor"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True)
    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.LAB_STAFF,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    REQUIRED_FIELDS = ["email", "first_name", "last_name"]

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["username"], name="user_username_idx"),
            models.Index(fields=["email"], name="user_email_idx"),
            models.Index(fields=["role"], name="user_role_idx"),
            models.Index(fields=["is_active"], name="user_active_idx"),
            models.Index(fields=["created_at"], name="user_created_idx"),
        ]

    def clean(self):
        super().clean()
        if self.email:
            self.email = self.email.strip().lower()
        if self.role not in self.Role.values:
            raise ValidationError({"role": "Invalid user role specified."})

    def __str__(self):
        return f"{self.username} ({self.role})"
