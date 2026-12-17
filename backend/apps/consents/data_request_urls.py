"""URL routes for visitor data correction, deletion, and export requests."""

from django.urls import path

from .views import DataRequestListCreateView, DataRequestResolveView

urlpatterns = [
    path("", DataRequestListCreateView.as_view(), name="data-request-list-create"),
    path("<uuid:request_id>/resolve/", DataRequestResolveView.as_view(), name="data-request-resolve"),
]
