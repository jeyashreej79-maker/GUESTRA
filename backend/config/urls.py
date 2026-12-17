"""Root URL configuration for GUESTRA."""

from django.conf import settings
from django.contrib import admin
from django.db import DatabaseError, connections
from django.http import FileResponse, JsonResponse
from django.urls import include, path, re_path
from django.views.static import serve as static_serve
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response


@api_view(["GET"])
@permission_classes([AllowAny])
def health_check(request):
    """API & database readiness probe failing safely without exposing internals."""
    try:
        with connections["default"].cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except DatabaseError:
        return Response(
            {"status": "degraded", "service": "guestra-backend", "database": "unavailable"},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return Response({"status": "ok", "service": "guestra-backend", "database": "ok"})


def spa_index(request):
    """Serve the built React SPA entrypoint for non-API routes."""
    index_path = settings.FRONTEND_DIST_DIR / "index.html"
    if not index_path.is_file():
        return JsonResponse(
            {"detail": "Frontend bundle not built. Run 'npm run build' in frontend/."},
            status=404,
        )
    return FileResponse(index_path.open("rb"), content_type="text/html; charset=utf-8")


def spa_asset(request, path):
    """Serve built Vite static assets under /assets/ cleanly in combined mode."""
    return static_serve(request, path, document_root=settings.FRONTEND_DIST_DIR / "assets")


urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/v1/health/", health_check, name="health-check"),
    path("api/auth/", include("apps.accounts.urls")),
    path("api/visitors/", include("apps.visitors.urls")),
    path("api/admin/visitors/", include("apps.visitors.admin_urls")),
    path("api/staff/dashboard/", include("apps.visits.staff_urls")),
    path("api/v1/visits/", include("apps.visits.urls")),
    path("api/consents/", include("apps.consents.urls")),
    path("api/v1/consents/", include("apps.consents.urls")),
    path("api/data-requests/", include("apps.consents.data_request_urls")),
    path("api/qrpasses/", include("apps.qrpasses.urls")),
    path("api/v1/qrpasses/", include("apps.qrpasses.urls")),
    path("api/security/", include("apps.qrpasses.security_urls")),
    path("api/reports/", include("apps.reports.urls")),
    path("api/v1/reports/", include("apps.reports.urls")),
    path("api/v1/auditlogs/", include("apps.auditlogs.urls")),
    path("api/ai/", include("apps.ai_services.urls")),
    path("assets/<path:path>", spa_asset, name="spa-assets"),
    re_path(
        r"^(?!api/|django-admin/|static/|media/|assets/).*$",
        spa_index,
        name="spa-index",
    ),
]
