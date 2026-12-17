from django.contrib import admin

from .models import Consent, DataRequest


@admin.register(Consent)
class ConsentAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "visitor",
        "data_processing_consent",
        "voice_processing_consent",
        "photo_consent",
        "consent_text_version",
        "consent_timestamp",
        "withdrawn_at",
    )
    list_filter = (
        "data_processing_consent",
        "voice_processing_consent",
        "photo_consent",
        "consent_text_version",
        "consent_timestamp",
    )
    search_fields = ("visitor__full_name", "consent_text_version")
    readonly_fields = ("id", "consent_timestamp")
    ordering = ("-consent_timestamp",)


@admin.register(DataRequest)
class DataRequestAdmin(admin.ModelAdmin):
    list_display = ("id", "visitor", "request_type", "status", "created_at", "resolved_at")
    list_filter = ("request_type", "status", "created_at")
    search_fields = ("visitor__full_name", "reason")
    readonly_fields = ("id", "created_at")
    ordering = ("-created_at",)
