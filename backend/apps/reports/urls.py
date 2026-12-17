"""URL routes for all 7 GUESTRA reports and CSV/PDF exports."""

from django.urls import path

from .views import (
    AuditActivityReportView,
    CheckInOutReportView,
    CurrentlyInsideReportView,
    DailyReportView,
    MonthlyReportView,
    OrganizationReportView,
    ReportExportCSVView,
    ReportExportPDFView,
    ReportSummaryView,
    VisitPurposeReportView,
)

urlpatterns = [
    path("summary/", ReportSummaryView.as_view(), name="report-summary"),
    path("daily/", DailyReportView.as_view(), name="report-daily"),
    path("monthly/", MonthlyReportView.as_view(), name="report-monthly"),
    path("check-in-out/", CheckInOutReportView.as_view(), name="report-checkinout"),
    path("currently-inside/", CurrentlyInsideReportView.as_view(), name="report-currently-inside"),
    path("purpose/", VisitPurposeReportView.as_view(), name="report-purpose"),
    path("organization/", OrganizationReportView.as_view(), name="report-organization"),
    path("audit-activity/", AuditActivityReportView.as_view(), name="report-audit-activity"),
    path("export/csv/", ReportExportCSVView.as_view(), name="report-export-csv"),
    path("export/pdf/", ReportExportPDFView.as_view(), name="report-export-pdf"),
]
