"""URL routes for explicit consent recording, history, and withdrawal."""

from django.urls import path

from .views import (
    ConsentCreateView,
    ConsentWithdrawView,
    PhotoConsentView,
    VisitorConsentHistoryView,
)

urlpatterns = [
    path("", ConsentCreateView.as_view(), name="consent-create"),
    path("photo/", PhotoConsentView.as_view(), name="consent-photo"),
    path("<uuid:visitor_id>/", VisitorConsentHistoryView.as_view(), name="consent-history"),
    path("<uuid:visitor_id>/withdraw/", ConsentWithdrawView.as_view(), name="consent-withdraw"),
]
