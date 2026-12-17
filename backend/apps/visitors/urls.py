"""URL routes for visitor registration, duplicate detection, and profile access."""

from django.urls import path

from .views import (
    VisitorCheckDuplicateView,
    VisitorConfirmImageDetailsView,
    VisitorDetailView,
    VisitorPdfView,
    VisitorPhotoView,
    VisitorRegisterView,
    VisitorTemporaryImageDeleteView,
)

urlpatterns = [
    path("register/", VisitorRegisterView.as_view(), name="visitor-register"),
    path(
        "confirm-image-details/",
        VisitorConfirmImageDetailsView.as_view(),
        name="visitor-confirm-image-details",
    ),
    path(
        "check-duplicate/",
        VisitorCheckDuplicateView.as_view(),
        name="visitor-check-duplicate",
    ),
    path("<uuid:visitor_id>/", VisitorDetailView.as_view(), name="visitor-detail"),
    path("<uuid:visitor_id>/photo/", VisitorPhotoView.as_view(), name="visitor-photo"),
    path("<uuid:visitor_id>/pdf/", VisitorPdfView.as_view(), name="visitor-pdf"),
    path(
        "<uuid:visitor_id>/temporary-image/",
        VisitorTemporaryImageDeleteView.as_view(),
        name="visitor-temporary-image-delete",
    ),
]
