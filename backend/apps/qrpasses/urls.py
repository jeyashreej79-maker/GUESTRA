"""URL routes for QR pass generation, download, issuance, listing, and verification."""

from django.urls import path

from .views import (
    QRPassDownloadForVisitView,
    QRPassGenerateForVisitView,
    QRPassIssueView,
    QRPassListView,
    QRPassVerifyView,
)

urlpatterns = [
    path("", QRPassListView.as_view(), name="qrpass-list"),
    path("issue/", QRPassIssueView.as_view(), name="qrpass-issue"),
    path("verify/", QRPassVerifyView.as_view(), name="qrpass-verify"),
    path("<uuid:visit_id>/generate/", QRPassGenerateForVisitView.as_view(), name="qrpass-generate"),
    path("<uuid:visit_id>/download/", QRPassDownloadForVisitView.as_view(), name="qrpass-download"),
]
