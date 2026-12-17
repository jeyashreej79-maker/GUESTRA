from django.contrib import admin

from .models import Visit


@admin.register(Visit)
class VisitAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "visitor",
        "purpose_category",
        "scheduled_date",
        "status",
        "check_in_time",
        "check_out_time",
        "created_at",
    )
    list_filter = ("status", "purpose_category", "scheduled_date", "created_at")
    search_fields = ("visitor__full_name", "visitor__organization", "purpose", "ai_summary")
    readonly_fields = ("id", "created_at", "updated_at")
    ordering = ("-created_at",)
