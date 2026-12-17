import { useCallback, useEffect, useState } from "react";
import {
  downloadStaffHistoryCsv,
  fetchVisitorPdfBlob,
  getStaffDashboardSummary,
  getStaffVisitorHistory,
  listStaffDashboardVisits,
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

const INITIAL_FILTERS = {
  full_name: "",
  phone: "",
  email: "",
  organization: "",
  host: "",
  visit_date: "",
  status: "",
  purpose_category: "",
};

function formatDateTime(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

export function StaffDashboard() {
  const [summary, setSummary] = useState(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(true);

  const [filters, setFilters] = useState({ ...INITIAL_FILTERS });
  const [appliedFilters, setAppliedFilters] = useState({ ...INITIAL_FILTERS });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [visitsData, setVisitsData] = useState({
    count: 0,
    page: 1,
    page_size: 10,
    total_pages: 1,
    has_next: false,
    has_previous: false,
    results: [],
  });
  const [isLoadingVisits, setIsLoadingVisits] = useState(true);

  const [selectedHistory, setSelectedHistory] = useState(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const loadSummary = useCallback(async () => {
    setIsLoadingSummary(true);
    try {
      const data = await getStaffDashboardSummary();
      setSummary(data);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to load dashboard summary.");
    } finally {
      setIsLoadingSummary(false);
    }
  }, []);

  const loadVisits = useCallback(async () => {
    setIsLoadingVisits(true);
    setErrorMessage("");
    try {
      const data = await listStaffDashboardVisits({
        ...appliedFilters,
        page,
        page_size: pageSize,
      });
      setVisitsData(data);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to load visitor records.");
    } finally {
      setIsLoadingVisits(false);
    }
  }, [appliedFilters, page, pageSize]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    loadVisits();
  }, [loadVisits]);

  const handleApplyFilters = (e) => {
    e.preventDefault();
    setPage(1);
    setAppliedFilters({ ...filters });
  };

  const handleClearFilters = () => {
    setFilters({ ...INITIAL_FILTERS });
    setAppliedFilters({ ...INITIAL_FILTERS });
    setPage(1);
  };

  const handleViewHistory = async (visitorId) => {
    setIsLoadingHistory(true);
    setErrorMessage("");
    try {
      const data = await getStaffVisitorHistory(visitorId);
      setSelectedHistory(data);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to load visitor visit history.");
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const handleOpenPdf = async (visitorId, filename) => {
    setErrorMessage("");
    try {
      const blob = await fetchVisitorPdfBlob(visitorId);
      if (typeof URL.createObjectURL === "function") {
        const url = URL.createObjectURL(blob);
        window.open(url, "_blank", "noopener,noreferrer");
        setTimeout(() => URL.revokeObjectURL?.(url), 60000);
      }
    } catch (err) {
      setErrorMessage(
        err?.response?.data?.detail || `Could not open PDF (${filename || "document"}).`
      );
    }
  };

  const perms = summary?.permissions || {};
  const canViewPii = Boolean(perms.can_view_contact_pii);
  const canViewAudit = Boolean(perms.can_view_audit_activity);
  const canViewPending = perms.can_view_pending !== false;
  const canViewRejected = perms.can_view_rejected !== false;

  const maxPurposeCount = Math.max(
    1,
    ...(summary?.purpose_summary || []).map((row) => row.count || 0)
  );

  return (
    <div className="space-y-6">
      {errorMessage && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorMessage}
        </div>
      )}

      {/* KPI Summary Sections */}
      {isLoadingSummary ? (
        <Card>
          <p className="text-sm text-slate-500">Loading dashboard metrics...</p>
        </Card>
      ) : (
        summary && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Card className="p-4">
                <p className="text-xs font-medium text-slate-500">Total</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {summary.total_visits ?? visitsData.count ?? 0}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-medium text-slate-500">Upcoming</p>
                <p className="mt-1 text-2xl font-bold text-blue-900">
                  {summary.upcoming_appointments ?? 0}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-medium text-slate-500">Arrived</p>
                <p className="mt-1 text-2xl font-bold text-sky-700">
                  {summary.arrived_visits ?? summary.currently_inside ?? 0}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-medium text-slate-500">Completed Welcomes</p>
                <p className="mt-1 text-2xl font-bold text-emerald-700">
                  {summary.completed_welcomes ?? 0}
                </p>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
              <Card className="p-4">
                <p className="text-xs font-medium text-slate-500">Total Visitors Today</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {summary.total_visitors_today}
                </p>
              </Card>
              {canViewPending && (
                <Card className="p-4">
                  <p className="text-xs font-medium text-slate-500">Pending Approvals</p>
                  <p className="mt-1 text-2xl font-bold text-amber-700">
                    {summary.pending_approvals}
                  </p>
                </Card>
              )}
              <Card className="p-4">
                <p className="text-xs font-medium text-slate-500">Currently Inside</p>
                <p className="mt-1 text-2xl font-bold text-sky-700">
                  {summary.currently_inside}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-medium text-slate-500">Completed Visits</p>
                <p className="mt-1 text-2xl font-bold text-emerald-700">
                  {summary.completed_visits}
                </p>
              </Card>
              {canViewRejected && (
                <Card className="p-4">
                  <p className="text-xs font-medium text-slate-500">Rejected Visits</p>
                  <p className="mt-1 text-2xl font-bold text-rose-700">
                    {summary.rejected_visits}
                  </p>
                </Card>
              )}
            </div>
          </div>
        )
      )}

      {/* 6 & 7: Visit Purpose Summary + Authorized Recent Audit Activity */}
      {summary && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className={canViewAudit ? "lg:col-span-6" : "lg:col-span-12"}>
            <Card title="Visit Purpose Summary" className="h-full">
              {summary.purpose_summary?.length === 0 ? (
                <p className="text-sm text-slate-500">No visits recorded yet.</p>
              ) : (
                <div className="space-y-3">
                  {summary.purpose_summary.map((item) => {
                    const widthPct = Math.round(((item.count || 0) / maxPurposeCount) * 100);
                    return (
                      <div key={item.purpose_category}>
                        <div className="mb-1 flex justify-between text-xs">
                          <span className="font-medium text-slate-700">
                            {item.purpose_category.replaceAll("_", " ")}
                          </span>
                          <span className="font-semibold text-slate-900">{item.count}</span>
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
          </div>

          {canViewAudit && (
            <div className="lg:col-span-6">
              <Card title="Recent Activity" className="h-full">
                {summary.recent_activity?.length === 0 ? (
                  <p className="text-sm text-slate-500">No recent audit activity.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 text-xs">
                    {summary.recent_activity.slice(0, 8).map((entry) => (
                      <li key={entry.id} className="flex items-center justify-between gap-2 py-2">
                        <div>
                          <span className="font-mono font-semibold text-slate-900">
                            {entry.action}
                          </span>
                          <span className="ml-2 text-slate-500">
                            by {entry.actor_username} ({entry.entity_type})
                          </span>
                        </div>
                        <span className="whitespace-nowrap text-slate-400">
                          {formatDateTime(entry.created_at)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          )}
        </div>
      )}

      {/* Server-side Visitor Search Filters */}
      <Card title="Visitor Search & Filters">
        <form onSubmit={handleApplyFilters} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
            <div>
              <label htmlFor="sd-full-name" className="mb-1 block text-xs font-medium text-slate-600">
                Full Name
              </label>
              <input
                id="sd-full-name"
                type="text"
                value={filters.full_name}
                onChange={(e) => setFilters((p) => ({ ...p, full_name: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {canViewPii && (
              <>
                <div>
                  <label htmlFor="sd-phone" className="mb-1 block text-xs font-medium text-slate-600">
                    Phone
                  </label>
                  <input
                    id="sd-phone"
                    type="text"
                    value={filters.phone}
                    onChange={(e) => setFilters((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="sd-email" className="mb-1 block text-xs font-medium text-slate-600">
                    Email
                  </label>
                  <input
                    id="sd-email"
                    type="text"
                    value={filters.email}
                    onChange={(e) => setFilters((p) => ({ ...p, email: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="sd-org" className="mb-1 block text-xs font-medium text-slate-600">
                Organization
              </label>
              <input
                id="sd-org"
                type="text"
                value={filters.organization}
                onChange={(e) => setFilters((p) => ({ ...p, organization: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="sd-host" className="mb-1 block text-xs font-medium text-slate-600">
                Host
              </label>
              <input
                id="sd-host"
                type="text"
                value={filters.host}
                onChange={(e) => setFilters((p) => ({ ...p, host: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="sd-date" className="mb-1 block text-xs font-medium text-slate-600">
                Visit Date
              </label>
              <input
                id="sd-date"
                type="date"
                value={filters.visit_date}
                onChange={(e) => setFilters((p) => ({ ...p, visit_date: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="sd-status" className="mb-1 block text-xs font-medium text-slate-600">
                Visit Status
              </label>
              <select
                id="sd-status"
                value={filters.status}
                onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">All statuses</option>
                {canViewPending && <option value="PENDING">PENDING</option>}
                <option value="APPROVED">APPROVED</option>
                <option value="CHECKED_IN">CHECKED IN</option>
                <option value="CHECKED_OUT">CHECKED OUT</option>
                {canViewRejected && <option value="REJECTED">REJECTED</option>}
              </select>
            </div>

            <div>
              <label htmlFor="sd-category" className="mb-1 block text-xs font-medium text-slate-600">
                Purpose Category
              </label>
              <select
                id="sd-category"
                value={filters.purpose_category}
                onChange={(e) => setFilters((p) => ({ ...p, purpose_category: e.target.value }))}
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

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={isLoadingVisits}>
                Apply Filters
              </Button>
              <Button type="button" variant="secondary" onClick={handleClearFilters}>
                Clear Filters
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => downloadStaffHistoryCsv(appliedFilters)}
              >
                Export CSV
              </Button>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-600">
              <label htmlFor="sd-page-size">Per page</label>
              <select
                id="sd-page-size"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </div>
          </div>
        </form>
      </Card>

      {/* Server-side Paginated Visits Table */}
      <Card title={`Visitor Directory (${visitsData.count})`}>
        {isLoadingVisits ? (
          <p className="py-6 text-center text-sm text-slate-500">Loading visitor records...</p>
        ) : visitsData.results.length === 0 ? (
          <div className="space-y-3 py-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              No visitor records match your filters.
            </p>
            <Button variant="secondary" onClick={handleClearFilters}>
              Clear Filters
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Visitor & Source</th>
                    {canViewPii && <th className="py-2 pr-3 font-medium">Contact</th>}
                    <th className="py-2 pr-3 font-medium">Host & Purpose</th>
                    <th className="py-2 pr-3 font-medium">Consent</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Check-In / Out</th>
                    <th className="py-2 font-medium">History</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visitsData.results.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-slate-900">{row.full_name}</p>
                        <p className="text-slate-500">{row.organization || "Independent"}</p>
                        {row.current_designation && (
                          <p className="text-[11px] text-slate-600">{row.current_designation}</p>
                        )}
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            {row.profile_source}
                          </span>
                          {row.has_pdf && (
                            <span className="inline-block rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-950">
                              PDF: {row.pdf_document_name || "Attached"}
                            </span>
                          )}
                        </div>
                      </td>
                      {canViewPii && (
                        <td className="py-2.5 pr-3 text-slate-600">
                          <p>{row.email || "—"}</p>
                          <p>{row.phone || "—"}</p>
                        </td>
                      )}
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-slate-800">{row.host_name}</p>
                        <p className="max-w-xs truncate text-slate-600">{row.purpose}</p>
                        <p className="text-[11px] text-slate-400">
                          {row.purpose_category.replaceAll("_", " ")}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3 text-[11px] text-slate-700">
                        <p>Data: {row.consent_status?.data_processing_consent ? "Yes" : "No"}</p>
                        <p>Voice: {row.consent_status?.voice_processing_consent ? "Yes" : "No"}</p>
                        <p>Photo: {row.consent_status?.photo_consent ? "Yes" : "No"}</p>
                      </td>
                      <td className="py-2.5 pr-3">
                        <StatusBadge status={row.status} />
                        {row.arrival_confirmed && (
                          <p className="mt-1 text-[10px] font-semibold text-emerald-700">
                            Arrival Confirmed
                          </p>
                        )}
                        {(row.welcome_announced || row.welcome_speech_approved) && (
                          <p className="text-[10px] text-blue-900">
                            Welcome: {row.welcome_announced ? "Announced" : "Ready"} (
                            {(row.voice_language || row.audio_preferences?.language || "en").toUpperCase()})
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-3 text-[11px] text-slate-600">
                        {row.scheduled_date && (
                          <p>
                            Appt: {row.scheduled_date}
                            {row.scheduled_time ? ` ${row.scheduled_time.slice(0, 5)}` : ""}
                          </p>
                        )}
                        <p>In: {formatDateTime(row.check_in_time)}</p>
                        <p>Out: {formatDateTime(row.check_out_time)}</p>
                      </td>
                      <td className="py-2.5">
                        <Button
                          variant="secondary"
                          className="px-2.5 py-1 text-xs"
                          onClick={() => handleViewHistory(row.visitor_id)}
                        >
                          Visit History ({row.visit_history_count})
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
              <span className="text-slate-600">
                Page {visitsData.page} of {visitsData.total_pages} ({visitsData.count} records)
              </span>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  className="px-3 py-1 text-xs"
                  disabled={!visitsData.has_previous || isLoadingVisits}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  className="px-3 py-1 text-xs"
                  disabled={!visitsData.has_next || isLoadingVisits}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* Visitor History Inspector */}
      {(isLoadingHistory || selectedHistory) && (
        <Card title={`Visit History: ${selectedHistory?.visitor?.full_name || "..."}`}>
          {isLoadingHistory ? (
            <p className="text-sm text-slate-500">Loading visit history...</p>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3">
                <span>
                  Profile Source: <strong>{selectedHistory.visitor?.profile_source}</strong> •
                  Data Consent:{" "}
                  <strong>
                    {selectedHistory.consent_status?.data_processing_consent ? "Yes" : "No"}
                  </strong>
                  {selectedHistory.visitor?.pdf_document_name && (
                    <>
                      {" "}• PDF:{" "}
                      <strong>{selectedHistory.visitor.pdf_document_name}</strong> (
                      {selectedHistory.visitor.pdf_page_count || 1}p)
                    </>
                  )}
                </span>
                <div className="flex flex-wrap gap-2">
                  {selectedHistory.visitor?.has_pdf && (
                    <Button
                      variant="secondary"
                      className="px-2.5 py-1 text-xs"
                      onClick={() =>
                        handleOpenPdf(
                          selectedHistory.visitor.id,
                          selectedHistory.visitor.pdf_document_name
                        )
                      }
                    >
                      View Uploaded PDF
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    className="px-2.5 py-1 text-xs"
                    onClick={() => setSelectedHistory(null)}
                  >
                    Close History
                  </Button>
                </div>
              </div>

              {selectedHistory.visitor?.ai_extraction_approved && (
                <div className="grid gap-2 rounded-xl border border-blue-900/15 bg-blue-50/40 p-3 sm:grid-cols-2">
                  <p><span className="font-semibold text-slate-600">Job Role:</span> {selectedHistory.visitor.job_role}</p>
                  <p><span className="font-semibold text-slate-600">Designation:</span> {selectedHistory.visitor.current_designation}</p>
                  <p><span className="font-semibold text-slate-600">Position:</span> {selectedHistory.visitor.current_professional_position}</p>
                  <p><span className="font-semibold text-slate-600">Education:</span> {selectedHistory.visitor.educational_qualification}</p>
                  <p className="sm:col-span-2"><span className="font-semibold text-slate-600">Skills:</span> {selectedHistory.visitor.skills_specializations}</p>
                  <p className="sm:col-span-2"><span className="font-semibold text-slate-600">Experience:</span> {selectedHistory.visitor.professional_experience}</p>
                  <p className="sm:col-span-2"><span className="font-semibold text-slate-600">Achievements:</span> {selectedHistory.visitor.major_achievements}</p>
                  <p className="sm:col-span-2"><span className="font-semibold text-slate-600">Projects:</span> {selectedHistory.visitor.projects_contributions}</p>
                  <p className="sm:col-span-2"><span className="font-semibold text-slate-600">Awards &amp; Certs:</span> {selectedHistory.visitor.awards_certifications}</p>
                  <p><span className="font-semibold text-slate-600">LinkedIn:</span> {selectedHistory.visitor.linkedin_profile}</p>
                  <p><span className="font-semibold text-slate-600">GitHub:</span> {selectedHistory.visitor.github_profile}</p>
                </div>
              )}

              <ul className="divide-y divide-slate-100">
                {(selectedHistory.visit_history || []).map((v) => (
                  <li key={v.id} className="space-y-1.5 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{v.purpose}</p>
                        <p className="text-slate-500">
                          {v.purpose_category}
                          {v.scheduled_date
                            ? ` • Appt: ${v.scheduled_date}${v.scheduled_time ? ` ${v.scheduled_time.slice(0, 5)}` : ""}`
                            : ""}{" "}
                          • Arrival: {v.arrival_confirmed ? "Confirmed" : "Pending"} • In:{" "}
                          {formatDateTime(v.check_in_time)} • Out: {formatDateTime(v.check_out_time)}
                        </p>
                      </div>
                      <StatusBadge status={v.status} />
                    </div>
                    {v.welcome_speech_text && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-700">
                        <p className="font-semibold text-slate-900">
                          Approved Welcome Speech ({(v.audio_preferences?.language || "en").toUpperCase()})
                          {v.welcome_played_at ? ` • Played: ${formatDateTime(v.welcome_played_at)}` : ""}
                        </p>
                        <p className="mt-1 whitespace-pre-wrap">{v.welcome_speech_text}</p>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
