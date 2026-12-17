from django.contrib import admin

from .models import Visitor


@admin.register(Visitor)
class VisitorAdmin(admin.ModelAdmin):
    list_display = (
        "full_name",
        "organization",
        "host_name",
        "profile_source",
        "data_processing_consent",
        "photo_consent",
        "status",
        "created_at",
    )
    list_filter = ("status", "profile_source", "data_processing_consent", "photo_consent", "created_at")
    search_fields = ("full_name", "email", "phone", "organization", "host_name")
    readonly_fields = ("id", "field_sources", "created_at", "updated_at")
    ordering = ("-created_at",)
