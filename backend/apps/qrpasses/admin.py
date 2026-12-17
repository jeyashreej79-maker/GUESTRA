from django.contrib import admin

from .models import QRPass


@admin.register(QRPass)
class QRPassAdmin(admin.ModelAdmin):
    list_display = ("id", "visitor", "visit", "issued_at", "expires_at", "is_used")
    list_filter = ("is_used", "issued_at", "expires_at")
    search_fields = ("visitor__full_name", "visit__id")
    # Never expose raw secure_token values in Django Admin pages.
    exclude = ("secure_token",)
    readonly_fields = ("id", "issued_at")
    ordering = ("-issued_at",)
