import { useCallback, useEffect, useState } from "react";
import {
  approveVisit,
  checkInVisit,
  checkOutVisit,
  getVisitDetail,
  issueQrPass,
  listVisits,
  rejectVisit,
  summarizeNotes,
} from "../../services/adminService";
import { Button, Card } from "../common";
import { VisitorPhotoPanel } from "../photo";
import { GuestArrivalWelcomePanel } from "../security/GuestArrivalWelcomePanel";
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

function formatDateTime(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

export function ApprovalsPanel({ canApprove, canCheckInOut, isSecurityOnly, isAuditor }) {
  const [visits, setVisits] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [selectedVisitId, setSelectedVisitId] = useState(null);
  const [selectedDetail, setSelectedDetail] = useState(null);

  const [statusFilter, setStatusFilter] = useState(isSecurityOnly ? "APPROVED" : "");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [actionBanner, setActionBanner] = useState("");

  const [notesInput, setNotesInput] = useState("");
  const [aiSummaryInput, setAiSummaryInput] = useState("");
  const [scheduledDateInput, setScheduledDateInput] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [issueQrOnApprove, setIssueQrOnApprove] = useState(true);
  const [qrExpiryHours, setQrExpiryHours] = useState(12);
  const [issuedQrPass, setIssuedQrPass] = useState(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [arrivalProfile, setArrivalProfile] = useState(null);

  const loadVisits = useCallback(async () => {
    setIsLoadingList(true);
    setErrorMessage("");
    try {
      const data = await listVisits({
        status: statusFilter,
        purpose_category: categoryFilter,
        search: searchQuery,
      });
      const rows = data.results || [];
      setVisits(rows);
      setTotalCount(data.count ?? rows.length);
      if (rows.length > 0 && !rows.some((r) => r.id === selectedVisitId)) {
        setSelectedVisitId(rows[0].id);
      } else if (rows.length === 0) {
        setSelectedVisitId(null);
        setSelectedDetail(null);
      }
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to load visit queue.");
    } finally {
      setIsLoadingList(false);
    }
  }, [statusFilter, categoryFilter, searchQuery, selectedVisitId]);

  const loadVisitDetail = useCallback(async (visitId) => {
    if (!visitId) {
      setSelectedDetail(null);
      return;
    }
    setIsLoadingDetail(true);
    try {
      const detail = await getVisitDetail(visitId);
      setSelectedDetail(detail);
      setNotesInput(detail.follow_up_notes || "");
      setAiSummaryInput(detail.ai_summary || "");
      setScheduledDateInput(detail.scheduled_date || "");
      setRejectReason("");
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to load visit details.");
    } finally {
      setIsLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    loadVisits();
  }, [loadVisits]);

  useEffect(() => {
    if (selectedVisitId) {
      setIssuedQrPass(null);
      setCopiedToken(false);
      setArrivalProfile(null);
      loadVisitDetail(selectedVisitId);
    }
  }, [selectedVisitId, loadVisitDetail]);

  const handleSummarizeNotes = async () => {
    if (!notesInput.trim() || !selectedDetail) return;
    setIsMutating(true);
    setErrorMessage("");
    try {
      const result = await summarizeNotes(notesInput, selectedDetail.purpose || "");
      setAiSummaryInput(result.summary || "");
      setActionBanner("Follow-up notes summarized with AI.");
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Could not summarize notes.");
    } finally {
      setIsMutating(false);
    }
  };

  const handleApprove = async () => {
    if (!selectedDetail) return;
    setIsMutating(true);
    setErrorMessage("");
    setActionBanner("");
    try {
      const data = await approveVisit(selectedDetail.id, {
        issue_qr: issueQrOnApprove,
        expires_hours: Number(qrExpiryHours) || 12,
        follow_up_notes: notesInput,
        ai_summary: aiSummaryInput,
        scheduled_date: scheduledDateInput || null,
      });
      setSelectedDetail(data.visit);
      setIssuedQrPass(data.qr_pass || null);
      setActionBanner("Visit approved" + (data.qr_pass ? " and signed QR pass issued." : "."));
      await loadVisits();
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to approve visit.");
    } finally {
      setIsMutating(false);
    }
  };

  const handleReject = async () => {
    if (!selectedDetail) return;
    setIsMutating(true);
    setErrorMessage("");
    setActionBanner("");
    try {
      const data = await rejectVisit(selectedDetail.id, rejectReason);
      setSelectedDetail(data.visit);
      setIssuedQrPass(null);
      setActionBanner("Visit rejected and recorded in audit log.");
      await loadVisits();
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to reject visit.");
    } finally {
      setIsMutating(false);
    }
  };

  const handleIssueQr = async () => {
    if (!selectedDetail) return;
    setIsMutating(true);
    setErrorMessage("");
    setActionBanner("");
    try {
      const qrPass = await issueQrPass(selectedDetail.id, Number(qrExpiryHours) || 12);
      setIssuedQrPass(qrPass);
      setActionBanner("New signed QR pass issued (previous unused passes superseded).");
      await loadVisitDetail(selectedDetail.id);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to issue QR pass.");
    } finally {
      setIsMutating(false);
    }
  };

  const handleCheckIn = async () => {
    if (!selectedDetail) return;
    setIsMutating(true);
    setErrorMessage("");
    setActionBanner("");
    try {
      const data = await checkInVisit(selectedDetail.id);
      setSelectedDetail(data.visit);
      setArrivalProfile(data.guest_arrival_profile || null);
      setIssuedQrPass(null);
      setActionBanner("Visitor checked in.");
      await loadVisits();
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to check in visitor.");
    } finally {
      setIsMutating(false);
    }
  };

  const handleCheckOut = async () => {
    if (!selectedDetail) return;
    setIsMutating(true);
    setErrorMessage("");
    setActionBanner("");
    try {
      const data = await checkOutVisit(selectedDetail.id, notesInput);
      setSelectedDetail(data.visit);
      setActionBanner("Visitor checked out.");
      await loadVisits();
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to check out visitor.");
    } finally {
      setIsMutating(false);
    }
  };

  const handleCopyToken = async (token) => {
    try {
      await navigator.clipboard?.writeText(token);
      setCopiedToken(true);
    } catch {
      setCopiedToken(false);
    }
  };

  const availableStatuses = isSecurityOnly
    ? ["APPROVED", "CHECKED_IN", "CHECKED_OUT"]
    : ["PENDING", "APPROVED", "CHECKED_IN", "CHECKED_OUT", "REJECTED"];

  return (
    <div className="space-y-4">
      {isAuditor && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Auditor view is strictly read-only. Approval, rejection, and check-in controls are disabled.
        </div>
      )}

      {errorMessage && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorMessage}
        </div>
      )}

      {actionBanner && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {actionBanner}
        </div>
      )}

      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <label htmlFor="visit-search" className="mb-1 block text-xs font-medium text-slate-600">
              Search visitor, host, org, or purpose
            </label>
            <input
              id="visit-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="e.g. Dr. Anand or IISc"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="visit-status-filter" className="mb-1 block text-xs font-medium text-slate-600">
              Status
            </label>
            <select
              id="visit-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            >
              <option value="">All visible statuses</option>
              {availableStatuses.map((s) => (
                <option key={s} value={s}>
                  {s.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="visit-category-filter" className="mb-1 block text-xs font-medium text-slate-600">
              Category
            </label>
            <select
              id="visit-category-filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            >
              <option value="">All categories</option>
              {PURPOSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </div>

          <Button variant="secondary" onClick={loadVisits} disabled={isLoadingList}>
            {isLoadingList ? "Refreshing..." : `Refresh (${totalCount})`}
          </Button>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Card title="Visit Queue" className="h-full">
            {isLoadingList ? (
              <p className="text-sm text-slate-500">Loading visits...</p>
            ) : visits.length === 0 ? (
              <p className="text-sm text-slate-500">No visits match the current filters.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {visits.map((visit) => {
                  const isSelected = visit.id === selectedVisitId;
                  return (
                    <li key={visit.id} className="py-2 first:pt-0 last:pb-0">
                      <button
                        type="button"
                        onClick={() => setSelectedVisitId(visit.id)}
                        className={`w-full rounded-xl border p-3 text-left transition ${
                          isSelected
                            ? "border-slate-900 bg-slate-50"
                            : "border-transparent hover:border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-slate-900">
                              {visit.visitor?.full_name || "Unknown Visitor"}
                            </p>
                            <p className="text-xs text-slate-600">
                              {visit.visitor?.organization || "Independent"} • Host:{" "}
                              {visit.visitor?.host_name}
                            </p>
                          </div>
                          <StatusBadge status={visit.status} />
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-xs text-slate-700">{visit.purpose}</p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {visit.purpose_category.replaceAll("_", " ")} •{" "}
                          {formatDateTime(visit.created_at)}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className="lg:col-span-7">
          <Card title="Visit Inspection & Actions" className="h-full">
            {!selectedVisitId ? (
              <p className="text-sm text-slate-500">Select a visit from the queue to inspect details.</p>
            ) : isLoadingDetail || !selectedDetail ? (
              <p className="text-sm text-slate-500">Loading visit details...</p>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {selectedDetail.visitor?.full_name}
                    </h3>
                    <p className="text-xs text-slate-600">
                      {selectedDetail.visitor?.organization || "Independent"} • Host:{" "}
                      {selectedDetail.visitor?.host_name}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {selectedDetail.visitor?.email || "No email"} •{" "}
                      {selectedDetail.visitor?.phone || "No phone"}
                    </p>
                  </div>
                  <StatusBadge status={selectedDetail.status} />
                </div>

                {selectedDetail.possible_duplicates?.length > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                    <p className="font-semibold">
                      Possible Duplicate Profile(s) Detected ({selectedDetail.possible_duplicates.length})
                    </p>
                    <p className="mt-1 text-amber-800">
                      Profiles are never merged automatically. Review before approving:
                    </p>
                    <ul className="mt-1.5 list-disc pl-4">
                      {selectedDetail.possible_duplicates.map((dup) => (
                        <li key={dup.visitor_id}>
                          {dup.full_name} ({dup.organization || "Independent"}) — matched on{" "}
                          {dup.match_reasons.join(", ")}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="grid gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-2">
                  <div>
                    <span className="font-medium text-slate-500">Purpose Category</span>
                    <p className="mt-0.5 font-semibold text-slate-800">
                      {selectedDetail.purpose_category.replaceAll("_", " ")}
                    </p>
                  </div>
                  <div>
                    <span className="font-medium text-slate-500">Profile Source</span>
                    <p className="mt-0.5 font-semibold text-slate-800">
                      {selectedDetail.visitor?.profile_source}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="font-medium text-slate-500">Visit Purpose</span>
                    <p className="mt-0.5 text-sm text-slate-900">{selectedDetail.purpose}</p>
                  </div>
                  <div>
                    <span className="font-medium text-slate-500">Check-In Time</span>
                    <p className="mt-0.5 text-slate-800">
                      {formatDateTime(selectedDetail.check_in_time)}
                    </p>
                  </div>
                  <div>
                    <span className="font-medium text-slate-500">Check-Out Time</span>
                    <p className="mt-0.5 text-slate-800">
                      {formatDateTime(selectedDetail.check_out_time)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                    Data Consent: {selectedDetail.visitor?.data_processing_consent ? "Yes" : "No"}
                  </span>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                    Photo Consent: {selectedDetail.visitor?.photo_consent ? "Yes" : "No"}
                  </span>
                  {selectedDetail.consents?.[0] && (
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                      Voice Consent:{" "}
                      {selectedDetail.consents[0].voice_processing_consent ? "Yes" : "No"} (
                      {selectedDetail.consents[0].consent_text_version})
                    </span>
                  )}
                </div>

                {!isAuditor && (canApprove || canCheckInOut) && (
                  <div className="space-y-3 border-t border-slate-100 pt-4">
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label
                          htmlFor="visit-notes-input"
                          className="text-xs font-medium text-slate-700"
                        >
                          Staff Follow-up Notes
                        </label>
                        {canApprove && (
                          <button
                            type="button"
                            onClick={handleSummarizeNotes}
                            disabled={isMutating || !notesInput.trim()}
                            className="text-xs font-medium text-slate-700 underline hover:text-slate-900 disabled:opacity-40"
                          >
                            Summarize with AI
                          </button>
                        )}
                      </div>
                      <textarea
                        id="visit-notes-input"
                        rows={2}
                        value={notesInput}
                        onChange={(e) => setNotesInput(e.target.value)}
                        placeholder="Escort instructions, badge notes, or check-out observations..."
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                      />
                    </div>

                    {aiSummaryInput && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                        <span className="font-semibold text-slate-900">AI Summary:</span>{" "}
                        {aiSummaryInput}
                      </div>
                    )}

                    <VisitorPhotoPanel
                      visitorId={selectedDetail.visitor?.id}
                      photoConsent={Boolean(selectedDetail.visitor?.photo_consent)}
                      canManagePhoto={Boolean(canApprove || canCheckInOut)}
                      onPhotoUpdated={() => loadVisitDetail(selectedDetail.id)}
                    />
                  </div>
                )}

                {canApprove && selectedDetail.status === "PENDING" && (
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="scheduled-date-input"
                          className="mb-1 block text-xs font-medium text-slate-600"
                        >
                          Scheduled Date (optional)
                        </label>
                        <input
                          id="scheduled-date-input"
                          type="date"
                          value={scheduledDateInput}
                          onChange={(e) => setScheduledDateInput(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="qr-expiry-input"
                          className="mb-1 block text-xs font-medium text-slate-600"
                        >
                          QR Pass Validity (hours)
                        </label>
                        <input
                          id="qr-expiry-input"
                          type="number"
                          min={1}
                          max={168}
                          value={qrExpiryHours}
                          onChange={(e) => setQrExpiryHours(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={issueQrOnApprove}
                        onChange={(e) => setIssueQrOnApprove(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Issue signed QR pass immediately upon approval
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button onClick={handleApprove} disabled={isMutating}>
                        Approve Visit
                      </Button>
                      <input
                        type="text"
                        aria-label="Rejection reason"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Rejection reason (optional)"
                        className="min-w-[180px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                      <Button
                        variant="secondary"
                        onClick={handleReject}
                        disabled={isMutating}
                        className="border-rose-300 text-rose-700 hover:bg-rose-50"
                      >
                        Reject Visit
                      </Button>
                    </div>
                  </div>
                )}

                {(canApprove || canCheckInOut) &&
                  (selectedDetail.status === "APPROVED" ||
                    selectedDetail.status === "CHECKED_IN") && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                      {canApprove && selectedDetail.status === "APPROVED" && (
                        <Button variant="secondary" onClick={handleIssueQr} disabled={isMutating}>
                          Issue / Re-issue QR Pass
                        </Button>
                      )}
                      {canCheckInOut && selectedDetail.status === "APPROVED" && (
                        <Button onClick={handleCheckIn} disabled={isMutating}>
                          Check In Visitor
                        </Button>
                      )}
                      {canCheckInOut && selectedDetail.status === "CHECKED_IN" && (
                        <Button onClick={handleCheckOut} disabled={isMutating}>
                          Check Out Visitor
                        </Button>
                      )}
                    </div>
                  )}

                {issuedQrPass && (
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-emerald-950">
                        Signed QR Pass Issued (Valid until {formatDateTime(issuedQrPass.expires_at)})
                      </p>
                      <Button
                        variant="secondary"
                        onClick={() => handleCopyToken(issuedQrPass.secure_token)}
                        className="px-3 py-1 text-xs"
                      >
                        {copiedToken ? "Copied" : "Copy Token"}
                      </Button>
                    </div>
                    <p className="mt-2 break-all rounded-lg border border-emerald-200 bg-white p-2 font-mono text-[11px] text-slate-900">
                      {issuedQrPass.secure_token}
                    </p>
                  </div>
                )}

                {arrivalProfile && (
                  <GuestArrivalWelcomePanel arrivalProfile={arrivalProfile} />
                )}

                {selectedDetail.qr_passes?.length > 0 && (
                  <div className="border-t border-slate-100 pt-3">
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      QR Pass History
                    </h4>
                    <ul className="space-y-1.5 text-xs">
                      {selectedDetail.qr_passes.map((qr) => (
                        <li
                          key={qr.id}
                          className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
                        >
                          <span className="font-mono text-slate-700">{qr.token_preview}</span>
                          <span className="text-slate-500">
                            Expires: {formatDateTime(qr.expires_at)}
                          </span>
                          <StatusBadge
                            status={qr.is_used ? "USED" : qr.is_expired ? "EXPIRED" : "ACTIVE"}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
