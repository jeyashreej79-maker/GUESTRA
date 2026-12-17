"""Reporting aggregation, 7 specialized reports, CSV export, and ReportLab PDF generation."""

import csv
from io import BytesIO, StringIO

from django.db.models import Count, Q
from django.db.models.functions import TruncDate, TruncMonth
from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from apps.auditlogs.models import AuditLog
from apps.consents.models import Consent
from apps.visits.models import Visit

REPORT_TYPES = {
    "daily",
    "monthly",
    "check_in_out",
    "currently_inside",
    "visit_purpose",
    "organization",
    "audit_activity",
}


def _sanitize_csv_cell(value) -> str:
    """Prevent CSV formula injection in spreadsheet applications."""
    text = "" if value is None else str(value)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


def normalize_report_type(raw_type: str | None, default: str = "daily") -> str:
    normalized = (raw_type or default).strip().lower().replace("-", "_")
    return normalized if normalized in REPORT_TYPES else default


def build_report_filename(report_type: str, ext: str) -> str:
    today_str = timezone.localdate().isoformat()
    safe_type = normalize_report_type(report_type).replace("_", "-")
    return f"guestra-{safe_type}-report-{today_str}.{ext}"


def filter_visits_queryset(params):
    """Apply date range, status, organization, and purpose filters to Visit querysets."""
    qs = Visit.objects.select_related("visitor").all()

    visit_status = (params.get("status") or "").strip().upper()
    if visit_status:
        qs = qs.filter(status=visit_status)

    category = (params.get("purpose_category") or "").strip().upper()
    if category:
        qs = qs.filter(purpose_category=category)

    purpose = (params.get("purpose") or "").strip()
    if purpose:
        qs = qs.filter(
            Q(purpose__icontains=purpose) | Q(purpose_category__icontains=purpose)
        )

    organization = (params.get("organization") or "").strip()
    if organization:
        qs = qs.filter(visitor__organization__icontains=organization)

    date_from = (params.get("date_from") or "").strip()
    if date_from:
        qs = qs.filter(Q(scheduled_date__gte=date_from) | Q(created_at__date__gte=date_from))

    date_to = (params.get("date_to") or "").strip()
    if date_to:
        qs = qs.filter(Q(scheduled_date__lte=date_to) | Q(created_at__date__lte=date_to))

    return qs


def _serialize_minimal_visit_row(visit: Visit) -> dict:
    """Serialize visit record for reports without unnecessary personal information (no email/phone/photo)."""
    return {
        "id": str(visit.id),
        "visitor_name": visit.visitor.full_name,
        "organization": visit.visitor.organization or "Independent",
        "host_name": visit.visitor.host_name,
        "purpose_category": visit.purpose_category,
        "purpose": visit.purpose,
        "status": visit.status,
        "scheduled_date": visit.scheduled_date.isoformat() if visit.scheduled_date else None,
        "check_in_time": visit.check_in_time.isoformat() if visit.check_in_time else None,
        "check_out_time": visit.check_out_time.isoformat() if visit.check_out_time else None,
        "created_at": visit.created_at.isoformat(),
    }


def build_report_summary(params) -> dict:
    """Compute overall visit status, purpose, organization, daily/monthly, and consent summaries."""
    qs = filter_visits_queryset(params)

    total_visits = qs.count()
    status_rows = qs.values("status").annotate(count=Count("id")).order_by("status")
    status_counts = {row["status"]: row["count"] for row in status_rows}

    category_rows = (
        qs.values("purpose_category")
        .annotate(count=Count("id"))
        .order_by("-count", "purpose_category")
    )
    by_category = [
        {"purpose_category": row["purpose_category"], "count": row["count"]}
        for row in category_rows
    ]

    org_rows = (
        qs.values("visitor__organization")
        .annotate(count=Count("id"))
        .order_by("-count", "visitor__organization")[:20]
    )
    by_organization = [
        {
            "organization": row["visitor__organization"] or "Independent",
            "count": row["count"],
        }
        for row in org_rows
    ]

    daily_rows = (
        qs.annotate(day=TruncDate("created_at"))
        .values("day")
        .annotate(count=Count("id"))
        .order_by("-day")[:31]
    )
    daily_counts = [
        {"date": row["day"].isoformat() if row["day"] else "", "count": row["count"]}
        for row in reversed(list(daily_rows))
    ]

    monthly_rows = (
        qs.annotate(month=TruncMonth("created_at"))
        .values("month")
        .annotate(count=Count("id"))
        .order_by("-month")[:12]
    )
    monthly_counts = [
        {
            "month": row["month"].strftime("%Y-%m") if row["month"] else "",
            "count": row["count"],
        }
        for row in reversed(list(monthly_rows))
    ]

    visitor_ids = qs.values_list("visitor_id", flat=True).distinct()
    consent_agg = Consent.objects.filter(
        visitor_id__in=visitor_ids,
        withdrawn_at__isnull=True,
    ).aggregate(
        total_consents=Count("id"),
        voice_opt_ins=Count("id", filter=Q(voice_processing_consent=True)),
        photo_opt_ins=Count("id", filter=Q(photo_consent=True)),
    )

    recent_visits = [_serialize_minimal_visit_row(v) for v in qs[:50]]

    return {
        "total_visits": total_visits,
        "status_counts": {
            "PENDING": status_counts.get(Visit.Status.PENDING, 0),
            "APPROVED": status_counts.get(Visit.Status.APPROVED, 0),
            "REJECTED": status_counts.get(Visit.Status.REJECTED, 0),
            "CHECKED_IN": status_counts.get(Visit.Status.CHECKED_IN, 0),
            "CHECKED_OUT": status_counts.get(Visit.Status.CHECKED_OUT, 0),
            "CANCELLED": status_counts.get(Visit.Status.CANCELLED, 0),
            "EXPIRED": status_counts.get(Visit.Status.EXPIRED, 0),
        },
        "by_category": by_category,
        "by_organization": by_organization,
        "daily_counts": daily_counts,
        "monthly_counts": monthly_counts,
        "consent_metrics": {
            "total_active_consents": consent_agg["total_consents"] or 0,
            "voice_opt_ins": consent_agg["voice_opt_ins"] or 0,
            "photo_opt_ins": consent_agg["photo_opt_ins"] or 0,
        },
        "recent_visits": recent_visits,
    }


def build_typed_report(report_type: str, params) -> dict:
    """Build structured report data for any of the 7 required report types."""
    normalized = normalize_report_type(report_type)
    qs = filter_visits_queryset(params)

    if normalized == "daily":
        target_date = (params.get("date") or "").strip()
        if target_date:
            qs = qs.filter(Q(scheduled_date=target_date) | Q(created_at__date=target_date))
        elif not params.get("date_from") and not params.get("date_to"):
            today = timezone.localdate()
            qs = qs.filter(Q(scheduled_date=today) | Q(created_at__date=today))
        rows = [_serialize_minimal_visit_row(v) for v in qs[:200]]
        breakdown = [
            {"date": r["day"].isoformat() if r["day"] else "", "count": r["count"]}
            for r in qs.annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(count=Count("id"))
            .order_by("day")
        ]
        return {
            "report_type": "daily",
            "total_count": qs.count(),
            "breakdown": breakdown,
            "results": rows,
        }

    if normalized == "monthly":
        rows = [_serialize_minimal_visit_row(v) for v in qs[:200]]
        breakdown = [
            {"month": r["month"].strftime("%Y-%m") if r["month"] else "", "count": r["count"]}
            for r in qs.annotate(month=TruncMonth("created_at"))
            .values("month")
            .annotate(count=Count("id"))
            .order_by("month")
        ]
        return {
            "report_type": "monthly",
            "total_count": qs.count(),
            "breakdown": breakdown,
            "results": rows,
        }

    if normalized == "check_in_out":
        qs = qs.filter(
            Q(check_in_time__isnull=False)
            | Q(status__in=[Visit.Status.CHECKED_IN, Visit.Status.CHECKED_OUT])
        )
        rows = [_serialize_minimal_visit_row(v) for v in qs[:200]]
        return {
            "report_type": "check_in_out",
            "total_count": qs.count(),
            "checked_in_count": qs.filter(status=Visit.Status.CHECKED_IN).count(),
            "checked_out_count": qs.filter(status=Visit.Status.CHECKED_OUT).count(),
            "results": rows,
        }

    if normalized == "currently_inside":
        qs = qs.filter(status=Visit.Status.CHECKED_IN)
        rows = [_serialize_minimal_visit_row(v) for v in qs[:200]]
        return {
            "report_type": "currently_inside",
            "total_count": qs.count(),
            "results": rows,
        }

    if normalized == "visit_purpose":
        breakdown = [
            {"purpose_category": r["purpose_category"], "count": r["count"]}
            for r in qs.values("purpose_category")
            .annotate(count=Count("id"))
            .order_by("-count", "purpose_category")
        ]
        rows = [_serialize_minimal_visit_row(v) for v in qs[:200]]
        return {
            "report_type": "visit_purpose",
            "total_count": qs.count(),
            "breakdown": breakdown,
            "results": rows,
        }

    if normalized == "organization":
        breakdown = [
            {"organization": r["visitor__organization"] or "Independent", "count": r["count"]}
            for r in qs.values("visitor__organization")
            .annotate(count=Count("id"))
            .order_by("-count", "visitor__organization")
        ]
        rows = [_serialize_minimal_visit_row(v) for v in qs[:200]]
        return {
            "report_type": "organization",
            "total_count": qs.count(),
            "breakdown": breakdown,
            "results": rows,
        }

    # audit_activity
    audit_qs = AuditLog.objects.select_related("user").all()
    date_from = (params.get("date_from") or "").strip()
    date_to = (params.get("date_to") or "").strip()
    if date_from:
        audit_qs = audit_qs.filter(created_at__date__gte=date_from)
    if date_to:
        audit_qs = audit_qs.filter(created_at__date__lte=date_to)
    action_filter = (params.get("action") or "").strip()
    if action_filter:
        audit_qs = audit_qs.filter(action__iexact=action_filter)

    rows = [
        {
            "id": str(log.id),
            "action": log.action,
            "entity_type": log.entity_type,
            "entity_id": log.entity_id,
            "actor_username": log.user.username if log.user else "kiosk / anonymous",
            "created_at": log.created_at.isoformat(),
        }
        for log in audit_qs[:200]
    ]
    return {
        "report_type": "audit_activity",
        "total_count": audit_qs.count(),
        "results": rows,
    }


def render_report_csv(report_type: str, params) -> str:
    """Render any of the 7 reports as a formula-safe UTF-8 CSV without unnecessary PII."""
    normalized = normalize_report_type(report_type)
    report_data = build_typed_report(normalized, params)
    buf = StringIO()
    writer = csv.writer(buf)

    if normalized == "audit_activity":
        writer.writerow(["Audit ID", "Action", "Entity Type", "Entity ID", "Actor", "Timestamp"])
        for row in report_data["results"]:
            writer.writerow(
                [
                    _sanitize_csv_cell(row["id"]),
                    _sanitize_csv_cell(row["action"]),
                    _sanitize_csv_cell(row["entity_type"]),
                    _sanitize_csv_cell(row["entity_id"]),
                    _sanitize_csv_cell(row["actor_username"]),
                    _sanitize_csv_cell(row["created_at"]),
                ]
            )
        return buf.getvalue()

    writer.writerow(
        [
            "Visit ID",
            "Visitor Name",
            "Organization",
            "Host Name",
            "Purpose Category",
            "Purpose",
            "Status",
            "Scheduled Date",
            "Check-In Time",
            "Check-Out Time",
            "Created At",
        ]
    )
    for row in report_data["results"]:
        writer.writerow(
            [
                _sanitize_csv_cell(row["id"]),
                _sanitize_csv_cell(row["visitor_name"]),
                _sanitize_csv_cell(row["organization"]),
                _sanitize_csv_cell(row["host_name"]),
                _sanitize_csv_cell(row["purpose_category"]),
                _sanitize_csv_cell(row["purpose"]),
                _sanitize_csv_cell(row["status"]),
                _sanitize_csv_cell(row["scheduled_date"] or ""),
                _sanitize_csv_cell(row["check_in_time"] or ""),
                _sanitize_csv_cell(row["check_out_time"] or ""),
                _sanitize_csv_cell(row["created_at"]),
            ]
        )
    return buf.getvalue()


def render_report_pdf(report_type: str, params) -> bytes:
    """Render any of the 7 reports as a ReportLab PDF without unnecessary PII."""
    normalized = normalize_report_type(report_type)
    report_data = build_typed_report(normalized, params)

    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=landscape(A4), topMargin=28, bottomMargin=28)
    styles = getSampleStyleSheet()
    title_label = normalized.replace("_", " ").title()

    elements = [
        Paragraph(f"GUESTRA — {title_label} Report", styles["Title"]),
        Spacer(1, 6),
        Paragraph(
            f"Generated: {timezone.localdate().isoformat()} | Total Records: {report_data['total_count']}",
            styles["Normal"],
        ),
        Spacer(1, 12),
    ]

    if normalized == "audit_activity":
        table_data = [["Timestamp", "Action", "Actor", "Entity Type", "Entity ID"]]
        for row in report_data["results"]:
            table_data.append(
                [
                    row["created_at"][:19],
                    row["action"],
                    row["actor_username"],
                    row["entity_type"],
                    row["entity_id"][:16],
                ]
            )
    else:
        table_data = [
            ["Visitor", "Organization", "Host", "Category", "Status", "Check-In / Out"]
        ]
        for row in report_data["results"]:
            in_out = (
                f"{(row['check_in_time'] or '-')[:16]} / {(row['check_out_time'] or '-')[:16]}"
                if row["check_in_time"]
                else (row["scheduled_date"] or row["created_at"][:10])
            )
            table_data.append(
                [
                    row["visitor_name"][:28],
                    row["organization"][:24],
                    row["host_name"][:24],
                    row["purpose_category"],
                    row["status"],
                    in_out,
                ]
            )

    if len(table_data) == 1:
        empty_row = ["No records match the selected filters."] + [""] * (len(table_data[0]) - 1)
        table_data.append(empty_row)

    table = Table(table_data, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(table)
    doc.build(elements)
    return buffer.getvalue()


def render_visits_csv(params) -> str:
    return render_report_csv(params.get("report_type", "daily"), params)


def render_visits_pdf(params) -> bytes:
    return render_report_pdf(params.get("report_type", "daily"), params)


def record_report_audit(
    *,
    action: str = "REPORT_EXPORTED",
    report_type: str = "daily",
    fmt: str = "json",
    actor,
    ip_address: str | None,
    params: dict,
) -> AuditLog:
    """Record report generation/export events in immutable AuditLog."""
    entry = AuditLog(
        user=actor if (actor and getattr(actor, "is_authenticated", False)) else None,
        action=action,
        entity_type="Report",
        entity_id=f"{report_type}:{fmt}".upper(),
        metadata={
            "report_type": report_type,
            "format": fmt,
            "filters": {
                k: v
                for k, v in params.items()
                if k in ("status", "purpose_category", "purpose", "organization", "date_from", "date_to", "date")
                and v
            },
        },
        ip_address=ip_address,
    )
    entry.full_clean()
    entry.save()
    return entry
