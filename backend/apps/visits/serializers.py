"""Serializers for visit listing, detail inspection, and lifecycle actions."""

from rest_framework import serializers

from apps.ai_services.tts_service import (
    estimate_sentence_timings,
    lookup_cached_welcome_audio,
    split_sentences,
)
from apps.qrpasses.serializers import QRPassSummarySerializer
from apps.visitors.models import Visitor
from apps.visitors.serializers import ConsentSummarySerializer, VisitorDetailSerializer

from .models import Visit


class CompactVisitorSerializer(serializers.ModelSerializer):
    """Compact visitor summary embedded in visit queue responses."""

    has_pdf = serializers.SerializerMethodField()

    class Meta:
        model = Visitor
        fields = (
            "id",
            "full_name",
            "email",
            "phone",
            "organization",
            "host_name",
            "job_role",
            "current_designation",
            "current_professional_position",
            "pdf_document_name",
            "pdf_page_count",
            "has_pdf",
            "ai_extraction_approved",
            "profile_source",
            "photo_consent",
            "data_processing_consent",
            "status",
        )
        read_only_fields = fields

    def get_has_pdf(self, obj: Visitor) -> bool:
        return bool(obj.pdf_document_path)


def build_guest_arrival_profile(visit: Visit) -> dict:
    """Build reception arrival payload without any facial recognition."""
    visitor = visit.visitor
    active_consent = (
        visitor.consents.filter(withdrawn_at__isnull=True)
        .order_by("-consent_timestamp")
        .first()
    )
    voice_consent = bool(active_consent.voice_processing_consent if active_consent else False)
    audio_prefs = visit.audio_preferences or {}
    speech_text = visit.welcome_speech_text or ""
    speech_lang = audio_prefs.get("language", "en")
    speech_voice = audio_prefs.get("voice", "") or audio_prefs.get("voice_uri", "")
    cached_audio = (
        lookup_cached_welcome_audio(text=speech_text, language=speech_lang, voice=speech_voice)
        if speech_text
        else None
    )
    fallback_sentences = split_sentences(speech_text)
    fallback_dur = round(max(2.0, len(speech_text.split()) / 2.2), 2) if speech_text else 0.0
    timings = (
        cached_audio["sentence_timings"]
        if cached_audio
        else estimate_sentence_timings(fallback_sentences, fallback_dur)
    )

    return {
        "visit_id": str(visit.id),
        "visitor_id": str(visitor.id),
        "full_name": visitor.full_name,
        "email": visitor.email or "Not Available",
        "linkedin_profile": visitor.linkedin_profile or "Not Available",
        "github_profile": visitor.github_profile or "Not Available",
        "job_role": visitor.job_role or "Not Available",
        "current_designation": visitor.current_designation or "Not Available",
        "organization": visitor.organization or "Not Available",
        "professional_experience": visitor.professional_experience or "Not Available",
        "major_achievements": visitor.major_achievements or "Not Available",
        "skills_specializations": visitor.skills_specializations or "Not Available",
        "projects_contributions": visitor.projects_contributions or "Not Available",
        "educational_qualification": visitor.educational_qualification or "Not Available",
        "awards_certifications": visitor.awards_certifications or "Not Available",
        "current_professional_position": visitor.current_professional_position or "Not Available",
        "host_name": visitor.host_name,
        "visit_purpose": visit.purpose,
        "visit_status": visit.status,
        "scheduled_date": visit.scheduled_date.isoformat() if visit.scheduled_date else None,
        "scheduled_time": visit.scheduled_time.isoformat() if visit.scheduled_time else None,
        "arrival_confirmed": bool(visit.arrival_confirmed),
        "welcome_announced": bool(visit.welcome_announced),
        "actual_arrival_time": visit.check_in_time.isoformat() if visit.check_in_time else None,
        "check_in_time": visit.check_in_time.isoformat() if visit.check_in_time else None,
        "photo_consent": bool(visitor.photo_consent),
        "has_photo": bool(visitor.photo_consent and visitor.photo_path),
        "voice_processing_consent": voice_consent,
        "pdf_document_name": visitor.pdf_document_name or "",
        "pdf_page_count": visitor.pdf_page_count or 0,
        "has_pdf": bool(visitor.pdf_document_path),
        "welcome_speech_text": speech_text,
        "welcome_speech_approved": bool(visit.welcome_speech_approved),
        "audio_preferences": audio_prefs,
        "welcome_audio_hash": cached_audio["audio_hash"] if cached_audio else audio_prefs.get("audio_hash"),
        "welcome_audio_url": cached_audio["audio_url"] if cached_audio else None,
        "audio_duration_seconds": cached_audio["duration_seconds"] if cached_audio else fallback_dur,
        "sentence_timings": timings,
        "welcome_played_at": visit.welcome_played_at.isoformat() if visit.welcome_played_at else None,
    }


class VisitListSerializer(serializers.ModelSerializer):
    """List serializer for visits in the Admin/Security/Staff portal."""

    visitor = CompactVisitorSerializer(read_only=True)
    active_qr_pass = serializers.SerializerMethodField()

    class Meta:
        model = Visit
        fields = (
            "id",
            "visitor",
            "purpose",
            "purpose_category",
            "follow_up_notes",
            "ai_summary",
            "scheduled_date",
            "scheduled_time",
            "welcome_speech_text",
            "welcome_speech_approved",
            "audio_preferences",
            "arrival_confirmed",
            "welcome_announced",
            "welcome_played_at",
            "check_in_time",
            "check_out_time",
            "status",
            "active_qr_pass",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_active_qr_pass(self, obj: Visit):
        latest = obj.qr_passes.order_by("-issued_at").first()
        if not latest:
            return None
        return QRPassSummarySerializer(latest).data


class VisitDetailSerializer(serializers.ModelSerializer):
    """Detailed visit serializer with full visitor profile, consents, and QR passes."""

    visitor = VisitorDetailSerializer(read_only=True)
    qr_passes = serializers.SerializerMethodField()
    consents = serializers.SerializerMethodField()

    class Meta:
        model = Visit
        fields = (
            "id",
            "visitor",
            "purpose",
            "purpose_category",
            "follow_up_notes",
            "ai_summary",
            "scheduled_date",
            "scheduled_time",
            "welcome_speech_text",
            "welcome_speech_approved",
            "audio_preferences",
            "arrival_confirmed",
            "welcome_announced",
            "welcome_played_at",
            "check_in_time",
            "check_out_time",
            "status",
            "qr_passes",
            "consents",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_qr_passes(self, obj: Visit):
        return QRPassSummarySerializer(obj.qr_passes.order_by("-issued_at"), many=True).data

    def get_consents(self, obj: Visit):
        return ConsentSummarySerializer(obj.visitor.consents.order_by("-consent_timestamp"), many=True).data


class VisitApproveSerializer(serializers.Serializer):
    """Validates optional parameters when approving a visit."""

    issue_qr = serializers.BooleanField(required=False, default=True)
    expires_hours = serializers.IntegerField(required=False, default=12, min_value=1, max_value=168)
    follow_up_notes = serializers.CharField(required=False, allow_blank=True, default=None, allow_null=True)
    ai_summary = serializers.CharField(required=False, allow_blank=True, default=None, allow_null=True)
    scheduled_date = serializers.DateField(required=False, allow_null=True, default=None)


class VisitRejectSerializer(serializers.Serializer):
    """Validates optional rejection reason."""

    reason = serializers.CharField(required=False, allow_blank=True, default="")


class VisitCheckoutSerializer(serializers.Serializer):
    """Validates optional follow-up notes on visitor check-out."""

    follow_up_notes = serializers.CharField(required=False, allow_blank=True, default=None, allow_null=True)
