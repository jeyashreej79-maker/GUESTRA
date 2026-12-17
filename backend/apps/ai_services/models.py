import uuid

from django.db import models


class PdfExtractionJob(models.Model):
    """Tracks asynchronous PDF validation, OCR/Gemini extraction, and progress polling."""

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        PROCESSING = "PROCESSING", "Processing"
        COMPLETED = "COMPLETED", "Completed"
        FAILED = "FAILED", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    progress_pct = models.PositiveSmallIntegerField(default=0)
    stage_label = models.CharField(max_length=120, default="Queued for processing")
    pdf_filename = models.CharField(max_length=255, blank=True, default="")
    file_size = models.PositiveIntegerField(default=0)
    page_count = models.PositiveIntegerField(default=0)
    ocr_used = models.BooleanField(default=False)
    language = models.CharField(max_length=10, default="en")
    temporary_pdf_id = models.CharField(max_length=64, blank=True, default="")
    temporary_pdf_token = models.CharField(max_length=256, blank=True, default="")
    result_json = models.JSONField(default=dict, blank=True)
    error_message = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status"], name="pdfjob_status_idx"),
            models.Index(fields=["created_at"], name="pdfjob_created_idx"),
        ]

    def __str__(self):
        return f"PdfExtractionJob {self.id} ({self.status})"


class WelcomeAudioCache(models.Model):
    """Stores cached server-side TTS welcome audio files keyed by sha256(text|voice|lang)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    cache_hash = models.CharField(max_length=64, unique=True)
    language = models.CharField(max_length=10, default="en")
    voice_name = models.CharField(max_length=120, default="")
    engine = models.CharField(max_length=40, default="edge_tts")
    audio_path = models.CharField(max_length=500)
    content_type = models.CharField(max_length=64, default="audio/mpeg")
    duration_seconds = models.FloatField(default=0.0)
    sentence_timings = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["cache_hash"], name="welcome_audio_hash_idx"),
        ]

    def __str__(self):
        return f"WelcomeAudioCache {self.cache_hash[:12]} ({self.language})"
