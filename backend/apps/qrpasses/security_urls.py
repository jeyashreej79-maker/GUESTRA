"""URL routes for security QR scanning, check-in, and check-out."""

from django.urls import path

from .views import (
    SecurityCheckInView,
    SecurityCheckOutView,
    SecurityScanQRView,
)

urlpatterns = [
    path("scan-qr/", SecurityScanQRView.as_view(), name="security-scan-qr"),
    path("check-in/", SecurityCheckInView.as_view(), name="security-check-in"),
    path("check-out/", SecurityCheckOutView.as_view(), name="security-check-out"),
]
