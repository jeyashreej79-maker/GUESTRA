import { useCallback, useEffect, useMemo, useState } from "react";
import {
  downloadReportCsv,
  downloadReportPdf,
  getReportSummary,
  getTypedReport,
} from "../../services/adminService";
import { Button, Card } from "../common";
import { StatusBadge } from "./StatusBadge";

const PURPOSE_CATEGORIES = [
  "MEETING",
  "LAB_TOUR",
  "RESEARCH_COLLABORATION",
  "DELIVERY",
  "MAINTENANCE",
  "INTERVIEW",
  "EVENT",
  "OTHER",
];

const REPORT_TYPE_OPTIONS = [
  { id: "daily", label: "Daily Visitor Report", auditOnly: false },
  { id: "monthly", label: "Monthly Visitor Report", auditOnly: false },
  { id: "check_in_out", label: "Check-In / Check-Out Report", auditOnly: false },
  { id: "currently_inside", label: "Currently Inside Report", auditOnly: false },
  { id: "visit_purpose", label: "Visit-Purpose Report", auditOnly: false },
  { id: "organization", label: "Organization-Wise Report", auditOnly: false },
  { id: "audit_activity", label: "Audit Activity Report", auditOnly: true },
];

export function ReportsPanel({ canViewAuditActivity = true }) {
  const [reportType, setReportType] = useState("daily");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [organizationFilter, setOrganizationFilter] = useState("");
  const [purposeFilter, setPurposeFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");

  const [summary, setSummary] = useState(null);
  const [typedReport, setTypedReport] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const availableReportTypes = useMemo(
    () => REPORT_TYPE_OPTIONS.filter((opt) => !opt.auditOnly || canViewAuditActivity),
    [canViewAuditActivity]
  );

  const currentFilters = useCallback(
    () => ({
      report_type: reportType,
      date_from: dateFrom,
      date_to: dateTo,
      status: statusFilter,
      organization: organizationFilter,
      purpose: purposeFilter,
      purpose_category: categoryFilter,
    }),
    [reportType, dateFrom, dateTo, statusFilter, organizationFilter, purposeFilter, categoryFilter]
  );

  const loadReports = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const filters = currentFilters();
      const [summaryRes, typedRes] = await Promise.all([
        getReportSummary(filters),
        typeof getTypedReport === "function"
          ? getTypedReport(reportType, filters).catch(() => null)
          : Promise.resolve(null),
      ]);
      setSummary(summaryRes);
      setTypedReport(typedRes);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to load visitor reports.");
    } finally {
      setIsLoading(false);
    }
  }, [currentFilters, reportType]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExport = async (format) => {
    setIsExporting(true);
    setErrorMessage("");
    try {
      if (format === "csv") {
        await downloadReportCsv(currentFilters());
      } else {
        await downloadReportPdf(currentFilters());
      }
    } catch (err) {
      setErrorMessage(
        err?.response?.data?.detail || `Failed to export ${format.toUpperCase()} report.`
      );
    } finally {
      setIsExporting(false);
    }
  };

  const counts = summary?.status_counts || {};
  const maxCategoryCount = Math.max(
    1,
    ...(summary?.by_category || []).map((item) => item.count || 0)
  );
  const activeResults = typedReport?.results ?? summary?.recent_visits ?? [];
  const activeReportMeta =
    availableReportTypes.find((r) => r.id === reportType) || availableReportTypes[0];

  return (
    <div className="space-y-6">
      {errorMessage && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorMessage}
        </div>
      )}

      {/* Report Type Selector */}
      <Card title="Report Type">
        <div className="flex flex-wrap gap-2">
          {availableReportTypes.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setReportType(opt.id)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                reportType === opt.id
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </Card>

      {/* Filters & Exports */}
      <Card>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
            <div>
              <label htmlFor="report-date-from" className="mb-1 block text-xs font-medium text-slate-600">
                From Date
              </label>
              <input
                id="report-date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="report-date-to" className="mb-1 block text-xs font-medium text-slate-600">
                To Date
              </label>
              <input
                id="report-date-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="report-status" className="mb-1 block text-xs font-medium text-slate-600">
                Status
              </label>
              <select
                id="report-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">All statuses</option>
                <option value="PENDING">PENDING</option>
                <option value="APPROVED">APPROVED</option>
                <option value="CHECKED_IN">CHECKED IN</option>
                <option value="CHECKED_OUT">CHECKED OUT</option>
                <option value="REJECTED">REJECTED</option>
              </select>
            </div>
            <div>
              <label htmlFor="report-organization" className="mb-1 block text-xs font-medium text-slate-600">
                Organization
              </label>
              <input
                id="report-organization"
                type="text"
                value={organizationFilter}
                onChange={(e) => setOrganizationFilter(e.target.value)}
                placeholder="e.g. Anna University"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="report-purpose-text" className="mb-1 block text-xs font-medium text-slate-600">
                Purpose
              </label>
              <input
                id="report-purpose-text"
                type="text"
                value={purposeFilter}
                onChange={(e) => setPurposeFilter(e.target.value)}
                placeholder="e.g. Lab tour"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="report-category" className="mb-1 block text-xs font-medium text-slate-600">
                Category
              </label>
              <select
                id="report-category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">All categories</option>
                {PURPOSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setDateFrom("");
                setDateTo("");
                setStatusFilter("");
                setOrganizationFilter("");
                setPurposeFilter("");
                setCategoryFilter("");
              }}
            >
              Clear Filters
            </Button>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() => handleExport("csv")}
                disabled={isExporting || isLoading}
              >
                Export CSV
              </Button>
              <Button
                onClick={() => handleExport("pdf")}
                disabled={isExporting || isLoading}
              >
                Export PDF
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {isLoading || !summary ? (
        <Card>
          <p className="text-sm text-slate-500">Loading analytics summary...</p>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Total Visits", value: summary.total_visits },
              { label: "Pending", value: counts.PENDING ?? 0 },
              { label: "Approved", value: counts.APPROVED ?? 0 },
              { label: "Checked In", value: counts.CHECKED_IN ?? 0 },
              { label: "Checked Out", value: counts.CHECKED_OUT ?? 0 },
              { label: "Rejected", value: counts.REJECTED ?? 0 },
            ].map((kpi) => (
              <Card key={kpi.label} className="p-4">
                <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{kpi.value}</p>
              </Card>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Visits by Purpose Category">
              {summary.by_category?.length === 0 ? (
                <p className="text-sm text-slate-500">No category data for selected filters.</p>
              ) : (
                <div className="space-y-3">
                  {summary.by_category.map((row) => {
                    const widthPct = Math.round(((row.count || 0) / maxCategoryCount) * 100);
                    return (
                      <div key={row.purpose_category}>
                        <div className="mb-1 flex justify-between text-xs">
                          <span className="font-medium text-slate-700">
                            {row.purpose_category.replaceAll("_", " ")}
                          </span>
                          <span className="font-semibold text-slate-900">{row.count}</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100">
                          <div
                            className="h-2 rounded-full bg-slate-900"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card title="Organization & Consent Summary">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Active Consents</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">
                    {summary.consent_metrics?.total_active_consents ?? 0}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Voice Opt-Ins</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">
                    {summary.consent_metrics?.voice_opt_ins ?? 0}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Photo Opt-Ins</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">
                    {summary.consent_metrics?.photo_opt_ins ?? 0}
                  </p>
                </div>
              </div>

              <h4 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Top Organizations
              </h4>
              {!summary.by_organization || summary.by_organization.length === 0 ? (
                <p className="text-xs text-slate-500">No organization data in range.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {summary.by_organization.slice(0, 6).map((org) => (
                    <li key={org.organization} className="flex justify-between py-1.5">
                      <span className="text-slate-700">{org.organization}</span>
                      <span className="font-semibold text-slate-900">{org.count} visit(s)</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card title={`${activeReportMeta?.label || "Report"} (${typedReport?.total_count ?? activeResults.length})`}>
            {activeResults.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">
                No records match the selected report filters.
              </p>
            ) : reportType === "audit_activity" && typedReport ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Action</th>
                      <th className="py-2 pr-3 font-medium">Actor</th>
                      <th className="py-2 pr-3 font-medium">Entity</th>
                      <th className="py-2 font-medium">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeResults.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2 pr-3 font-mono font-semibold text-slate-900">{row.action}</td>
                        <td className="py-2 pr-3 text-slate-700">{row.actor_username}</td>
                        <td className="py-2 pr-3 text-slate-600">{row.entity_type}</td>
                        <td className="py-2 text-slate-500">{row.created_at}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Visitor</th>
                      <th className="py-2 pr-3 font-medium">Organization</th>
                      <th className="py-2 pr-3 font-medium">Host</th>
                      <th className="py-2 pr-3 font-medium">Category</th>
                      <th className="py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeResults.map((v) => (
                      <tr key={v.id}>
                        <td className="py-2 pr-3 font-medium text-slate-900">{v.visitor_name}</td>
                        <td className="py-2 pr-3 text-slate-600">{v.organization || "—"}</td>
                        <td className="py-2 pr-3 text-slate-700">{v.host_name}</td>
                        <td className="py-2 pr-3 text-slate-600">
                          {v.purpose_category?.replaceAll("_", " ")}
                        </td>
                        <td className="py-2">
                          <StatusBadge status={v.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
