"""Admin-only approval workflow views for GUESTRA."""

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsAdmin
from apps.auditlogs.models import AuditLog
from apps.consents.models import Consent
from apps.consents.serializers import ConsentRecordSerializer
from apps.qrpasses.serializers import QRPassSummarySerializer
from apps.visits.models import Visit
from apps.visits.services import approve_visit, reject_visit

from .models import Visitor
from .serializers import VisitorDetailSerializer, VisitSummarySerializer
from .services import TRACKED_SOURCE_FIELDS, extract_client_ip, find_possible_duplicates

DELETED_OR_INACTIVE_VISITOR_STATUSES = {
    Visitor.Status.PENDING_DELETION,
    Visitor.Status.ANONYMIZED,
    Visitor.Status.INACTIVE,
}


def _resolve_field_sources(visitor: Visitor, visit: Visit | None) -> tuple[dict[str, str], list[str]]:
    """Build per-field source metadata and list all Gemini-extracted fields."""
    raw_sources = dict(visitor.field_sources or {})
    field_values = {
        "full_name": visitor.full_name,
        "email": visitor.email,
        "phone": visitor.phone,
        "organization": visitor.organization,
        "host_name": visitor.host_name,
        "purpose": visit.purpose if visit else "",
        "follow_up_notes": visit.follow_up_notes if visit else "",
    }
    resolved = {}
    gemini_fields = []
    for field in TRACKED_SOURCE_FIELDS:
        val = (field_values.get(field) or "").strip()
        if not val:
            resolved[field] = "NOT_PROVIDED"
        else:
            src = raw_sources.get(field) or visitor.profile_source or Visitor.ProfileSource.GUEST_TYPED
            resolved[field] = src
            if src == Visitor.ProfileSource.GEMINI_EXTRACTED:
                gemini_fields.append(field)
    return resolved, gemini_fields


def _build_consent_status(visitor: Visitor) -> dict:
    """Summarize the visitor's active consent state prior to approval."""
    active_consent = (
        Consent.objects.filter(visitor=visitor, withdrawn_at__isnull=True)
        .order_by("-consent_timestamp")
        .first()
    )
    return {
        "has_active_consent": active_consent is not None,
        "data_processing_consent": bool(
            visitor.data_processing_consent
            and (active_consent.data_processing_consent if active_consent else True)
        ),
        "voice_processing_consent": bool(
            active_consent.voice_processing_consent if active_consent else False
        ),
        "photo_consent": bool(
            active_consent.photo_consent if active_consent else visitor.photo_consent
        ),
        "consent_text_version": active_consent.consent_text_version if active_consent else "",
        "consent_timestamp": (
            active_consent.consent_timestamp.isoformat() if active_consent else None
        ),
    }


def _is_visit_expired(visit: Visit | None) -> bool:
    if not visit:
        return False
    if visit.status == Visit.Status.EXPIRED:
        return True
    if visit.scheduled_date and visit.scheduled_date < timezone.localdate():
        return True
    return False


def _serialize_admin_visitor_item(visitor: Visitor, visit: Visit | None, include_details: bool = False) -> dict:
    field_sources_resolved, gemini_fields = _resolve_field_sources(visitor, visit)
    consent_status = _build_consent_status(visitor)
    is_deleted = visitor.status in DELETED_OR_INACTIVE_VISITOR_STATUSES
    is_expired = _is_visit_expired(visit)

    latest_qr = visit.qr_passes.order_by("-issued_at").first() if visit else None
    duplicates = find_possible_duplicates(
        full_name=visitor.full_name,
        email=visitor.email,
        phone=visitor.phone,
        organization=visitor.organization,
        exclude_visitor_id=visitor.id,
    )

    can_approve = bool(
        visit
        and visit.status == Visit.Status.PENDING
        and not is_deleted
        and not is_expired
        and visitor.data_processing_consent
        and consent_status["has_active_consent"]
    )
    can_reject = bool(visit and visit.status == Visit.Status.PENDING and visitor.status != Visitor.Status.ANONYMIZED)

    payload = {
        "id": str(visitor.id),
        "visitor_id": str(visitor.id),
        "visit_id": str(visit.id) if visit else None,
        "visitor": VisitorDetailSerializer(visitor).data,
        "visit": VisitSummarySerializer(visit).data if visit else None,
        "consent_status": consent_status,
        "field_sources_resolved": field_sources_resolved,
        "gemini_extracted_fields": gemini_fields,
        "has_gemini_extracted": len(gemini_fields) > 0,
        "possible_duplicates": duplicates,
        "qr_pass": QRPassSummarySerializer(latest_qr).data if latest_qr else None,
        "is_expired": is_expired,
        "is_deleted_or_inactive": is_deleted,
        "can_approve": can_approve,
        "can_reject": can_reject,
    }

    if include_details:
        consents_qs = Consent.objects.filter(visitor=visitor).order_by("-consent_timestamp")
        payload["consent_history"] = ConsentRecordSerializer(consents_qs, many=True).data
        if visit:
            payload["qr_passes"] = QRPassSummarySerializer(
                visit.qr_passes.order_by("-issued_at"), many=True
            ).data
            payload["visit"]["ai_summary"] = visit.ai_summary
            payload["visit"]["scheduled_time"] = (
                visit.scheduled_time.isoformat() if visit.scheduled_time else None
            )
            payload["visit"]["welcome_speech_text"] = visit.welcome_speech_text or ""
            payload["visit"]["welcome_speech_approved"] = bool(visit.welcome_speech_approved)
            payload["visit"]["audio_preferences"] = visit.audio_preferences or {}
            payload["visit"]["arrival_confirmed"] = bool(visit.arrival_confirmed)
            payload["visit"]["welcome_announced"] = bool(visit.welcome_announced)
            payload["visit"]["welcome_played_at"] = (
                visit.welcome_played_at.isoformat() if visit.welcome_played_at else None
            )
            payload["visit"]["check_in_time"] = (
                visit.check_in_time.isoformat() if visit.check_in_time else None
            )
            payload["visit"]["check_out_time"] = (
                visit.check_out_time.isoformat() if visit.check_out_time else None
            )
        else:
            payload["qr_passes"] = []

    return payload


def _resolve_visitor_and_visit(identifier, visit_id_param: str = "") -> tuple[Visitor | None, Visit | None]:
    visitor = Visitor.objects.filter(id=identifier).first()
    if visitor:
        qs = visitor.visits.prefetch_related("qr_passes").order_by("-created_at")
        if visit_id_param:
            visit = qs.filter(id=visit_id_param).first()
        else:
            visit = qs.filter(status=Visit.Status.PENDING).first() or qs.first()
        return visitor, visit

    visit = Visit.objects.select_related("visitor").prefetch_related("qr_passes").filter(id=identifier).first()
    if visit:
        return visit.visitor, visit
    return None, None


class AdminApproveSerializer(serializers.Serializer):
    """Validates explicit admin confirmation before final visitor approval."""

    confirm = serializers.BooleanField(required=True)
    issue_qr = serializers.BooleanField(required=False, default=True)
    expires_hours = serializers.IntegerField(required=False, default=12, min_value=1, max_value=168)
    follow_up_notes = serializers.CharField(required=False, allow_blank=True, default=None, allow_null=True)
    scheduled_date = serializers.DateField(required=False, allow_null=True, default=None)

    def validate_confirm(self, value: bool) -> bool:
        if not value:
            raise serializers.ValidationError(
                "Explicit admin confirmation is required before final approval."
            )
        return value


class AdminRejectSerializer(serializers.Serializer):
    """Validates mandatory rejection reason."""

    reason = serializers.CharField(required=True, allow_blank=False, max_length=1000)

    def validate_reason(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Rejection reason is mandatory.")
        return cleaned


class AdminPendingVisitorsView(APIView):
    """List pending visitor approval requests for ADMIN users."""

    permission_classes = [IsAdmin]

    def get(self, request):
        qs = (
            Visit.objects.select_related("visitor")
            .prefetch_related("visitor__consents", "qr_passes")
            .filter(status=Visit.Status.PENDING)
            .exclude(visitor__status__in=DELETED_OR_INACTIVE_VISITOR_STATUSES)
            .order_by("-created_at")
        )

        search = request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(
                Q(visitor__full_name__icontains=search)
                | Q(visitor__organization__icontains=search)
                | Q(visitor__host_name__icontains=search)
                | Q(purpose__icontains=search)
            )

        items = [_serialize_admin_visitor_item(v.visitor, v) for v in qs[:100]]
        return Response(
            {
                "count": qs.count(),
                "results": items,
            },
            status=status.HTTP_200_OK,
        )


class AdminApprovalHistoryView(APIView):
    """List completed approval/rejection decisions and audit actors for ADMIN users."""

    permission_classes = [IsAdmin]

    def get(self, request):
        decision_statuses = [
            Visit.Status.APPROVED,
            Visit.Status.REJECTED,
            Visit.Status.CHECKED_IN,
            Visit.Status.CHECKED_OUT,
            Visit.Status.EXPIRED,
            Visit.Status.CANCELLED,
        ]
        qs = (
            Visit.objects.select_related("visitor")
            .prefetch_related("visitor__consents", "qr_passes")
            .filter(status__in=decision_statuses)
            .order_by("-updated_at")
        )

        status_filter = request.query_params.get("status", "").strip().upper()
        if status_filter:
            qs = qs.filter(status=status_filter)

        search = request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(
                Q(visitor__full_name__icontains=search)
                | Q(visitor__organization__icontains=search)
                | Q(visitor__host_name__icontains=search)
                | Q(purpose__icontains=search)
            )

        visits = list(qs[:100])
        visit_ids = [str(v.id) for v in visits]
        decision_logs = (
            AuditLog.objects.select_related("user")
            .filter(
                entity_type="Visit",
                entity_id__in=visit_ids,
                action__in=["VISIT_APPROVED", "VISIT_REJECTED"],
            )
            .order_by("-created_at")
        )
        latest_log_by_visit = {}
        for log in decision_logs:
            if log.entity_id not in latest_log_by_visit:
                latest_log_by_visit[log.entity_id] = log

        results = []
        for visit in visits:
            item = _serialize_admin_visitor_item(visit.visitor, visit)
            log = latest_log_by_visit.get(str(visit.id))
            item["decision_actor"] = log.user.username if (log and log.user) else "System"
            item["decision_action"] = log.action if log else visit.status
            item["decision_at"] = log.created_at.isoformat() if log else visit.updated_at.isoformat()
            item["rejection_reason"] = (
                log.metadata.get("reason", "") if (log and isinstance(log.metadata, dict)) else ""
            )
            results.append(item)

        return Response(
            {
                "count": qs.count(),
                "results": results,
            },
            status=status.HTTP_200_OK,
        )


class AdminVisitorDetailView(APIView):
    """Retrieve complete visitor details, field sources, Gemini flags, and consent status."""

    permission_classes = [IsAdmin]

    def get(self, request, visitor_id):
        visit_id_param = request.query_params.get("visit_id", "").strip()
        visitor, visit = _resolve_visitor_and_visit(visitor_id, visit_id_param)
        if not visitor:
            return Response({"detail": "Visitor record not found."}, status=status.HTTP_404_NOT_FOUND)

        return Response(
            _serialize_admin_visitor_item(visitor, visit, include_details=True),
            status=status.HTTP_200_OK,
        )


class AdminVisitorApproveView(APIView):
    """Approve a pending visitor visit after explicit confirmation and generate QR pass."""

    permission_classes = [IsAdmin]

    def post(self, request, visitor_id):
        serializer = AdminApproveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        params = serializer.validated_data

        visit_id_param = request.query_params.get("visit_id", "").strip()
        visitor, visit = _resolve_visitor_and_visit(visitor_id, visit_id_param)
        if not visitor or not visit:
            return Response({"detail": "Visitor or visit record not found."}, status=status.HTTP_404_NOT_FOUND)

        if visitor.status in DELETED_OR_INACTIVE_VISITOR_STATUSES:
            return Response(
                {"detail": f"Cannot approve visitor with status {visitor.status}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        consent_status = _build_consent_status(visitor)
        if not visitor.data_processing_consent or not consent_status["has_active_consent"]:
            return Response(
                {"detail": "Cannot approve a visitor without active data-processing consent."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if _is_visit_expired(visit):
            return Response(
                {"detail": "Cannot approve an expired visit record."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if visit.status == Visit.Status.APPROVED:
            return Response(
                {"detail": "Duplicate approval blocked: this visit has already been approved."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if visit.status != Visit.Status.PENDING:
            return Response(
                {"detail": f"Only PENDING visits can be approved (current status: {visit.status})."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            updated_visit, qr_pass = approve_visit(
                visit=visit,
                actor=request.user,
                issue_qr=params["issue_qr"],
                expires_hours=params["expires_hours"],
                follow_up_notes=params["follow_up_notes"],
                scheduled_date=params["scheduled_date"],
                ip_address=extract_client_ip(request),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages[0] if exc.messages else "Unable to approve visitor."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        response_payload = _serialize_admin_visitor_item(visitor, updated_visit, include_details=True)
        if qr_pass:
            qr_data = QRPassSummarySerializer(qr_pass).data
            qr_data["secure_token"] = qr_pass.secure_token
            response_payload["issued_qr_pass"] = qr_data
        else:
            response_payload["issued_qr_pass"] = None

        return Response(response_payload, status=status.HTTP_200_OK)


class AdminVisitorRejectView(APIView):
    """Reject a pending visitor visit with a mandatory reason and audit log."""

    permission_classes = [IsAdmin]

    def post(self, request, visitor_id):
        serializer = AdminRejectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        visit_id_param = request.query_params.get("visit_id", "").strip()
        visitor, visit = _resolve_visitor_and_visit(visitor_id, visit_id_param)
        if not visitor or not visit:
            return Response({"detail": "Visitor or visit record not found."}, status=status.HTTP_404_NOT_FOUND)

        if visitor.status == Visitor.Status.ANONYMIZED:
            return Response(
                {"detail": "Cannot reject an anonymized visitor record."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if visit.status != Visit.Status.PENDING:
            return Response(
                {"detail": f"Only PENDING visits can be rejected (current status: {visit.status})."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            updated_visit = reject_visit(
                visit=visit,
                actor=request.user,
                reason=serializer.validated_data["reason"],
                ip_address=extract_client_ip(request),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages[0] if exc.messages else "Unable to reject visitor."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            _serialize_admin_visitor_item(visitor, updated_visit, include_details=True),
            status=status.HTTP_200_OK,
        )
