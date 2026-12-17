"""API views for QR pass generation, download, listing, scanning, check-in, and check-out."""

from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import HttpResponse
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.permissions import (
    CanApproveVisitors,
    CanCheckInOutVisitors,
    CanScanQRCodes,
    DenyAuditorWrites,
)
from apps.visits.models import Visit
from apps.visits.serializers import build_guest_arrival_profile

from .models import QRPass
from .serializers import (
    QRPassGenerateSerializer,
    QRPassIssueSerializer,
    QRPassSummarySerializer,
    QRPassVerifySerializer,
    SecurityCheckInSerializer,
    SecurityCheckOutSerializer,
)
from .services import (
    extract_client_ip,
    issue_qr_pass_for_visit,
    render_qr_pass_pdf,
    security_check_in,
    security_check_out,
    verify_qr_pass,
)


class QRPassListView(APIView):
    """List issued QR passes for authorized staff (raw tokens are masked)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        if request.user.role not in (
            User.Role.ADMIN,
            User.Role.SECURITY_STAFF,
            User.Role.AUDITOR,
        ):
            return Response(
                {"detail": "You do not have permission to view QR passes."},
                status=status.HTTP_403_FORBIDDEN,
            )

        qs = QRPass.objects.select_related("visitor", "visit").all()
        visit_id = request.query_params.get("visit_id", "").strip()
        if visit_id:
            qs = qs.filter(visit_id=visit_id)

        is_used = request.query_params.get("is_used", "").strip().lower()
        if is_used in ("true", "false"):
            qs = qs.filter(is_used=(is_used == "true"))

        return Response(
            QRPassSummarySerializer(qs[:100], many=True).data,
            status=status.HTTP_200_OK,
        )


class QRPassIssueView(APIView):
    """Issue a signed QR pass for an approved visit (Admin only)."""

    permission_classes = [CanApproveVisitors, DenyAuditorWrites]

    def post(self, request):
        serializer = QRPassIssueSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        visit = Visit.objects.select_related("visitor").filter(
            id=serializer.validated_data["visit_id"]
        ).first()
        if not visit:
            return Response({"detail": "Visit not found."}, status=status.HTTP_404_NOT_FOUND)

        try:
            qr_pass = issue_qr_pass_for_visit(
                visit=visit,
                actor=request.user,
                expires_hours=serializer.validated_data["expires_hours"],
                ip_address=extract_client_ip(request),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages[0] if exc.messages else "Cannot issue QR pass."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = QRPassSummarySerializer(qr_pass).data
        data["secure_token"] = qr_pass.secure_token
        return Response(data, status=status.HTTP_201_CREATED)


class QRPassGenerateForVisitView(APIView):
    """POST /api/qrpasses/{visit_id}/generate/ — Generate a secure QR pass for an approved visit."""

    permission_classes = [CanApproveVisitors, DenyAuditorWrites]

    def post(self, request, visit_id):
        serializer = QRPassGenerateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        visit = Visit.objects.select_related("visitor").filter(id=visit_id).first()
        if not visit:
            return Response({"detail": "Visit not found."}, status=status.HTTP_404_NOT_FOUND)

        try:
            qr_pass = issue_qr_pass_for_visit(
                visit=visit,
                actor=request.user,
                expires_hours=serializer.validated_data["expires_hours"],
                ip_address=extract_client_ip(request),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages[0] if exc.messages else "Cannot generate QR pass."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = QRPassSummarySerializer(qr_pass).data
        data["secure_token"] = qr_pass.secure_token
        return Response(data, status=status.HTTP_201_CREATED)


class QRPassDownloadForVisitView(APIView):
    """GET /api/qrpasses/{visit_id}/download/ — Download active QR pass as PDF (Admin only)."""

    permission_classes = [CanApproveVisitors]

    def get(self, request, visit_id):
        visit = Visit.objects.select_related("visitor").filter(id=visit_id).first()
        if not visit:
            return Response({"detail": "Visit not found."}, status=status.HTTP_404_NOT_FOUND)

        qr_pass = (
            QRPass.objects.select_related("visitor", "visit")
            .filter(visit=visit, is_used=False)
            .order_by("-issued_at")
            .first()
        )
        if not qr_pass:
            return Response(
                {"detail": "No active QR pass exists for this visit."},
                status=status.HTTP_404_NOT_FOUND,
            )

        pdf_bytes = render_qr_pass_pdf(qr_pass)
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="guestra-qrpass-{visit.id}.pdf"'
        response["Cache-Control"] = "no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response


class QRPassVerifyView(APIView):
    """Verify a QR pass signature/expiry and optionally check in the visitor."""

    permission_classes = [CanScanQRCodes, DenyAuditorWrites]

    def post(self, request):
        serializer = QRPassVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        result = verify_qr_pass(
            raw_token=serializer.validated_data["token"],
            actor=request.user,
            consume_checkin=serializer.validated_data["consume_checkin"],
            ip_address=extract_client_ip(request),
        )
        qr_pass = result["qr_pass"]
        payload = {
            "valid": result["valid"],
            "reason": result["reason"],
            "detail": result["detail"],
            "checked_in": result["checked_in"],
            "qr_pass": QRPassSummarySerializer(qr_pass).data if qr_pass else None,
        }
        http_status = status.HTTP_200_OK if result["valid"] else status.HTTP_400_BAD_REQUEST
        return Response(payload, status=http_status)


class SecurityScanQRView(APIView):
    """POST /api/security/scan-qr/ — Validate a scanned QR pass on the backend."""

    permission_classes = [CanScanQRCodes, DenyAuditorWrites]

    def post(self, request):
        serializer = QRPassVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        result = verify_qr_pass(
            raw_token=serializer.validated_data["token"],
            actor=request.user,
            consume_checkin=False,
            ip_address=extract_client_ip(request),
        )
        qr_pass = result["qr_pass"]
        payload = {
            "valid": result["valid"],
            "reason": result["reason"],
            "detail": result["detail"],
            "qr_pass": QRPassSummarySerializer(qr_pass).data if qr_pass else None,
            "visit_id": str(qr_pass.visit_id) if qr_pass else None,
            "visitor_id": str(qr_pass.visitor_id) if qr_pass else None,
            "photo_consent": bool(qr_pass.visitor.photo_consent) if qr_pass else False,
            "visit_status": qr_pass.visit.status if qr_pass else None,
            "next_action": "CHECK_IN" if result["valid"] else None,
        }
        http_status = status.HTTP_200_OK if result["valid"] else status.HTTP_400_BAD_REQUEST
        return Response(payload, status=http_status)


class SecurityCheckInView(APIView):
    """POST /api/security/check-in/ — Transition APPROVED -> CHECKED_IN (single-use)."""

    permission_classes = [CanCheckInOutVisitors, DenyAuditorWrites]

    def post(self, request):
        serializer = SecurityCheckInSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            outcome = security_check_in(
                token=serializer.validated_data["token"],
                visit_id=serializer.validated_data["visit_id"],
                actor=request.user,
                ip_address=extract_client_ip(request),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages[0] if exc.messages else "Unable to check in visitor."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        visit = outcome["visit"]
        qr_pass = outcome["qr_pass"]
        return Response(
            {
                "detail": "Visitor checked in successfully.",
                "visit_id": str(visit.id),
                "visitor_id": str(visit.visitor_id),
                "photo_consent": bool(visit.visitor.photo_consent),
                "visit_status": visit.status,
                "check_in_time": visit.check_in_time.isoformat() if visit.check_in_time else None,
                "visitor_name": visit.visitor.full_name,
                "host_name": visit.visitor.host_name,
                "qr_pass": QRPassSummarySerializer(qr_pass).data if qr_pass else None,
                "guest_arrival_profile": build_guest_arrival_profile(visit),
            },
            status=status.HTTP_200_OK,
        )


class SecurityCheckOutView(APIView):
    """POST /api/security/check-out/ — Transition CHECKED_IN -> CHECKED_OUT."""

    permission_classes = [CanCheckInOutVisitors, DenyAuditorWrites]

    def post(self, request):
        serializer = SecurityCheckOutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            visit = security_check_out(
                visit_id=serializer.validated_data["visit_id"],
                token=serializer.validated_data["token"],
                follow_up_notes=serializer.validated_data["follow_up_notes"],
                actor=request.user,
                ip_address=extract_client_ip(request),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages[0] if exc.messages else "Unable to check out visitor."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "detail": "Visitor checked out successfully.",
                "visit_id": str(visit.id),
                "visit_status": visit.status,
                "check_in_time": visit.check_in_time.isoformat() if visit.check_in_time else None,
                "check_out_time": visit.check_out_time.isoformat() if visit.check_out_time else None,
                "visitor_name": visit.visitor.full_name,
                "host_name": visit.visitor.host_name,
            },
            status=status.HTTP_200_OK,
        )
