"""API views for consent recording, consent history, withdrawal, and data requests."""

from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.permissions import (
    CanApproveVisitors,
    DenyAuditorWrites,
)
from apps.accounts.throttles import KioskRateThrottle
from apps.auditlogs.models import AuditLog
from apps.visitors.models import Visitor
from apps.visitors.services import extract_client_ip

from .models import Consent, DataRequest
from .serializers import (
    ConsentCreateSerializer,
    ConsentRecordSerializer,
    ConsentWithdrawSerializer,
    DataRequestCreateSerializer,
    DataRequestResolveSerializer,
    DataRequestSerializer,
    PhotoConsentSerializer,
)
from .services import (
    create_data_request,
    record_visitor_consent,
    resolve_data_request,
    withdraw_visitor_consent,
)


def _deny_if_auditor(user) -> Response | None:
    if user and user.is_authenticated and user.role == User.Role.AUDITOR:
        return Response(
            {"detail": "Auditors have read-only access and cannot modify consent or data requests."},
            status=status.HTTP_403_FORBIDDEN,
        )
    return None


class ConsentCreateView(APIView):
    """Record explicit, separate consent flags with timestamp, version, and IP address."""

    permission_classes = [AllowAny]
    throttle_classes = [KioskRateThrottle]

    def post(self, request):
        denied = _deny_if_auditor(request.user)
        if denied:
            return denied

        serializer = ConsentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        visitor = Visitor.objects.filter(id=data["visitor_id"]).first()
        if not visitor:
            return Response({"detail": "Visitor not found."}, status=status.HTTP_404_NOT_FOUND)

        try:
            consent = record_visitor_consent(
                visitor=visitor,
                data_processing_consent=data["data_processing_consent"],
                voice_processing_consent=data["voice_processing_consent"],
                photo_consent=data["photo_consent"],
                consent_text_version=data["consent_text_version"],
                actor=request.user,
                ip_address=extract_client_ip(request),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages[0] if exc.messages else "Unable to record consent."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            ConsentRecordSerializer(consent, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class VisitorConsentHistoryView(APIView):
    """Retrieve a visitor's full consent history, active flags, and related data requests."""

    permission_classes = [AllowAny]
    throttle_classes = [KioskRateThrottle]

    def get(self, request, visitor_id):
        visitor = Visitor.objects.filter(id=visitor_id).first()
        if not visitor:
            return Response({"detail": "Visitor not found."}, status=status.HTTP_404_NOT_FOUND)

        if request.user and request.user.is_authenticated:
            if not request.user.is_active:
                return Response(status=status.HTTP_403_FORBIDDEN)
            if request.user.role == User.Role.SECURITY_STAFF:
                has_approved = visitor.visits.filter(
                    status__in=["APPROVED", "CHECKED_IN", "CHECKED_OUT"]
                ).exists()
                if not has_approved:
                    return Response(
                        {"detail": "Security staff can only inspect approved or active visitors."},
                        status=status.HTTP_403_FORBIDDEN,
                    )

        history_qs = Consent.objects.filter(visitor=visitor).order_by("-consent_timestamp")
        active_consent = history_qs.filter(withdrawn_at__isnull=True).first()
        data_requests = DataRequest.objects.filter(visitor=visitor).order_by("-created_at")

        is_staff = bool(request.user and request.user.is_authenticated)
        return Response(
            {
                "visitor_id": str(visitor.id),
                "visitor_name": visitor.full_name if is_staff else "",
                "visitor_status": visitor.status,
                "data_processing_consent": bool(active_consent and active_consent.data_processing_consent),
                "voice_processing_consent": bool(active_consent and active_consent.voice_processing_consent),
                "photo_consent": bool(active_consent and active_consent.photo_consent),
                "active_consent": (
                    ConsentRecordSerializer(active_consent, context={"request": request}).data
                    if active_consent
                    else None
                ),
                "history": ConsentRecordSerializer(
                    history_qs, many=True, context={"request": request}
                ).data,
                "data_requests": DataRequestSerializer(
                    data_requests, many=True, context={"request": request}
                ).data,
            },
            status=status.HTTP_200_OK,
        )


class ConsentWithdrawView(APIView):
    """Withdraw one or more consent types for a visitor with audit logging."""

    permission_classes = [AllowAny]
    throttle_classes = [KioskRateThrottle]

    def post(self, request, visitor_id):
        denied = _deny_if_auditor(request.user)
        if denied:
            return denied

        visitor = Visitor.objects.filter(id=visitor_id).first()
        if not visitor:
            return Response({"detail": "Visitor not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = ConsentWithdrawSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            result = withdraw_visitor_consent(
                visitor=visitor,
                consent_types=serializer.validated_data["resolved_types"],
                reason=serializer.validated_data["reason"],
                actor=request.user,
                ip_address=extract_client_ip(request),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages[0] if exc.messages else "Unable to withdraw consent."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "visitor_id": str(visitor.id),
                "visitor_status": result["visitor"].status,
                "withdrawn_types": result["withdrawn_types"],
                "withdrawn_at": result["withdrawn_at"].isoformat(),
                "active_consent": (
                    ConsentRecordSerializer(
                        result["new_active_consent"], context={"request": request}
                    ).data
                    if result["new_active_consent"]
                    else None
                ),
            },
            status=status.HTTP_200_OK,
        )


class DataRequestListCreateView(APIView):
    """Submit a guest data request (POST) or list requests for authorized staff (GET)."""

    throttle_classes = [KioskRateThrottle]

    def get_permissions(self):
        if self.request.method == "GET":
            return [IsAuthenticated()]
        return [AllowAny()]

    def get(self, request):
        user = request.user
        if not user.is_active or user.role not in (
            User.Role.ADMIN,
            User.Role.LAB_STAFF,
            User.Role.AUDITOR,
        ):
            return Response(
                {"detail": "You do not have permission to view visitor data requests."},
                status=status.HTTP_403_FORBIDDEN,
            )

        qs = DataRequest.objects.select_related("visitor").all()
        visitor_id = request.query_params.get("visitor_id", "").strip()
        if visitor_id:
            qs = qs.filter(visitor_id=visitor_id)

        req_status = request.query_params.get("status", "").strip().upper()
        if req_status:
            qs = qs.filter(status=req_status)

        req_type = request.query_params.get("request_type", "").strip().upper()
        if req_type:
            qs = qs.filter(request_type=req_type)

        return Response(
            {
                "count": qs.count(),
                "results": DataRequestSerializer(
                    qs[:100], many=True, context={"request": request}
                ).data,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        denied = _deny_if_auditor(request.user)
        if denied:
            return denied

        serializer = DataRequestCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        visitor = Visitor.objects.filter(id=data["visitor_id"]).first()
        if not visitor:
            return Response({"detail": "Visitor not found."}, status=status.HTTP_404_NOT_FOUND)

        try:
            req = create_data_request(
                visitor=visitor,
                request_type=data["request_type"],
                reason=data["reason"],
                actor=request.user,
                ip_address=extract_client_ip(request),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages[0] if exc.messages else "Unable to create data request."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            DataRequestSerializer(req, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class DataRequestResolveView(APIView):
    """Approve, reject, or complete a visitor DataRequest (Admin only)."""

    permission_classes = [CanApproveVisitors, DenyAuditorWrites]

    def post(self, request, request_id):
        data_request = DataRequest.objects.select_related("visitor").filter(id=request_id).first()
        if not data_request:
            return Response({"detail": "Data request not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = DataRequestResolveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            updated = resolve_data_request(
                data_request=data_request,
                new_status=serializer.validated_data["status"],
                resolution_note=serializer.validated_data["resolution_note"],
                actor=request.user,
                ip_address=extract_client_ip(request),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages[0] if exc.messages else "Unable to resolve data request."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            DataRequestSerializer(updated, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class PhotoConsentView(APIView):
    """Record explicit pre-capture photo, OCR, and storage consent with audit log."""

    permission_classes = [AllowAny]
    throttle_classes = [KioskRateThrottle]

    def post(self, request):
        denied = _deny_if_auditor(request.user)
        if denied:
            return denied

        serializer = PhotoConsentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        visitor = None
        if data.get("visitor_id"):
            visitor = Visitor.objects.filter(id=data["visitor_id"]).first()
            if not visitor:
                return Response({"detail": "Visitor not found."}, status=status.HTTP_404_NOT_FOUND)

        ip_addr = extract_client_ip(request)
        actor = request.user if request.user and request.user.is_authenticated else None
        consent_timestamp = timezone.now()

        if visitor and visitor.data_processing_consent:
            latest_consent = (
                Consent.objects.filter(visitor=visitor, withdrawn_at__isnull=True)
                .order_by("-consent_timestamp")
                .first()
            )
            record_visitor_consent(
                visitor=visitor,
                data_processing_consent=True,
                voice_processing_consent=bool(
                    latest_consent.voice_processing_consent if latest_consent else False
                ),
                photo_consent=bool(data["photo_storage_consent"]),
                consent_text_version=data["consent_text_version"],
                actor=actor,
                ip_address=ip_addr,
            )

        audit = AuditLog.objects.create(
            user=actor,
            action="PHOTO_CONSENT_RECORDED",
            entity_type="Visitor" if visitor else "PhotoConsentSession",
            entity_id=str(visitor.id) if visitor else "pre-registration",
            metadata={
                "photo_processing_consent": True,
                "document_processing_consent": bool(data["document_processing_consent"]),
                "photo_storage_consent": bool(data["photo_storage_consent"]),
                "consent_text_version": data["consent_text_version"],
            },
            ip_address=ip_addr,
        )

        return Response(
            {
                "consent_audit_id": str(audit.id),
                "visitor_id": str(visitor.id) if visitor else None,
                "photo_processing_consent": True,
                "document_processing_consent": bool(data["document_processing_consent"]),
                "photo_storage_consent": bool(data["photo_storage_consent"]),
                "consent_text_version": data["consent_text_version"],
                "consent_timestamp": consent_timestamp.isoformat(),
            },
            status=status.HTTP_201_CREATED,
        )
