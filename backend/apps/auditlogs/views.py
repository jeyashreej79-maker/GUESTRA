"""Read-only API views for inspecting immutable security and compliance audit logs."""

from django.db.models import Q
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import CanViewAuditLogs

from .models import AuditLog
from .serializers import AuditLogSerializer


class AuditLogListView(APIView):
    """Return filtered immutable AuditLog entries for ADMIN and AUDITOR roles."""

    permission_classes = [CanViewAuditLogs]

    def get(self, request):
        qs = AuditLog.objects.select_related("user").all()

        action = request.query_params.get("action", "").strip()
        if action:
            qs = qs.filter(action__iexact=action)

        entity_type = request.query_params.get("entity_type", "").strip()
        if entity_type:
            qs = qs.filter(entity_type__iexact=entity_type)

        search = request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(
                Q(action__icontains=search)
                | Q(entity_type__icontains=search)
                | Q(entity_id__icontains=search)
                | Q(user__username__icontains=search)
            )

        date_from = request.query_params.get("date_from", "").strip()
        if date_from:
            qs = qs.filter(created_at__date__gte=date_from)

        date_to = request.query_params.get("date_to", "").strip()
        if date_to:
            qs = qs.filter(created_at__date__lte=date_to)

        return Response(
            {
                "count": qs.count(),
                "results": AuditLogSerializer(qs[:150], many=True).data,
            },
            status=status.HTTP_200_OK,
        )
