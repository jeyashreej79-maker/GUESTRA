"""API views for all 7 GUESTRA reports and CSV/PDF exports with RBAC and audit logging."""

from django.http import HttpResponse
from rest_framework import status
from rest_framework.permissions import SAFE_METHODS, BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import Capability, user_has_permission
from apps.visitors.services import extract_client_ip

from .services import (
    build_report_filename,
    build_report_summary,
    build_typed_report,
    normalize_report_type,
    record_report_audit,
    render_report_csv,
    render_report_pdf,
)


class CanReadReportsOrCompliance(BasePermission):
    """Allow read-only report access to ADMIN, LAB_STAFF, and AUDITOR roles."""

    def has_permission(self, request, view):
        if request.method not in SAFE_METHODS:
            return False
        user = request.user
        return any(
            user_has_permission(user, cap)
            for cap in (
                Capability.VIEW_REPORTS,
                Capability.VIEW_PERMITTED_REPORTS,
                Capability.VIEW_COMPLIANCE_RECORDS,
            )
        )


def _check_report_type_permission(user, report_type: str) -> Response | None:
    if normalize_report_type(report_type) == "audit_activity":
        if not user_has_permission(user, Capability.VIEW_AUDIT_LOGS):
            return Response(
                {"detail": "You do not have permission to access the audit activity report."},
                status=status.HTTP_403_FORBIDDEN,
            )
    return None


class ReportSummaryView(APIView):
    """Return aggregated visit, purpose, organization, and consent metrics."""

    permission_classes = [CanReadReportsOrCompliance]

    def get(self, request):
        summary = build_report_summary(request.query_params)
        return Response(summary, status=status.HTTP_200_OK)


class BaseTypedReportView(APIView):
    """Shared base view for individual typed report endpoints."""

    permission_classes = [CanReadReportsOrCompliance]
    report_type = "daily"

    def get(self, request):
        denied = _check_report_type_permission(request.user, self.report_type)
        if denied:
            return denied

        data = build_typed_report(self.report_type, request.query_params)
        record_report_audit(
            action="REPORT_GENERATED",
            report_type=self.report_type,
            fmt="json",
            actor=request.user,
            ip_address=extract_client_ip(request),
            params=request.query_params.dict(),
        )
        return Response(data, status=status.HTTP_200_OK)


class DailyReportView(BaseTypedReportView):
    report_type = "daily"


class MonthlyReportView(BaseTypedReportView):
    report_type = "monthly"


class CheckInOutReportView(BaseTypedReportView):
    report_type = "check_in_out"


class CurrentlyInsideReportView(BaseTypedReportView):
    report_type = "currently_inside"


class VisitPurposeReportView(BaseTypedReportView):
    report_type = "visit_purpose"


class OrganizationReportView(BaseTypedReportView):
    report_type = "organization"


class AuditActivityReportView(BaseTypedReportView):
    report_type = "audit_activity"


class ReportExportCSVView(APIView):
    """Export any permitted report type as a downloadable UTF-8 CSV file."""

    permission_classes = [CanReadReportsOrCompliance]

    def get(self, request):
        report_type = normalize_report_type(request.query_params.get("report_type"), default="daily")
        denied = _check_report_type_permission(request.user, report_type)
        if denied:
            return denied

        csv_content = render_report_csv(report_type, request.query_params)
        filename = build_report_filename(report_type, "csv")
        record_report_audit(
            action="REPORT_EXPORTED",
            report_type=report_type,
            fmt="csv",
            actor=request.user,
            ip_address=extract_client_ip(request),
            params=request.query_params.dict(),
        )
        response = HttpResponse(csv_content, content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        response["Cache-Control"] = "no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response


class ReportExportPDFView(APIView):
    """Export any permitted report type as a downloadable PDF file."""

    permission_classes = [CanReadReportsOrCompliance]

    def get(self, request):
        report_type = normalize_report_type(request.query_params.get("report_type"), default="daily")
        denied = _check_report_type_permission(request.user, report_type)
        if denied:
            return denied

        pdf_bytes = render_report_pdf(report_type, request.query_params)
        filename = build_report_filename(report_type, "pdf")
        record_report_audit(
            action="REPORT_EXPORTED",
            report_type=report_type,
            fmt="pdf",
            actor=request.user,
            ip_address=extract_client_ip(request),
            params=request.query_params.dict(),
        )
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        response["Cache-Control"] = "no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response
