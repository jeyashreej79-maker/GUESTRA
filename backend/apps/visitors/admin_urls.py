"""URL routes for ADMIN-only visitor approval workflow."""

from django.urls import path

from .admin_views import (
    AdminApprovalHistoryView,
    AdminPendingVisitorsView,
    AdminVisitorApproveView,
    AdminVisitorDetailView,
    AdminVisitorRejectView,
)

urlpatterns = [
    path("pending/", AdminPendingVisitorsView.as_view(), name="admin-visitors-pending"),
    path("history/", AdminApprovalHistoryView.as_view(), name="admin-visitors-history"),
    path("<uuid:visitor_id>/", AdminVisitorDetailView.as_view(), name="admin-visitor-detail"),
    path("<uuid:visitor_id>/approve/", AdminVisitorApproveView.as_view(), name="admin-visitor-approve"),
    path("<uuid:visitor_id>/reject/", AdminVisitorRejectView.as_view(), name="admin-visitor-reject"),
]
