import { useCallback, useEffect, useState } from "react";
import {
  getConsentHistory,
  listDataRequests,
  resolveDataRequest,
} from "../../services/privacyService";
import { Button, Card } from "../common";
import { StatusBadge } from "./StatusBadge";

function formatDateTime(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

export function DataRequestsPanel({ canResolve, isAuditor }) {
  const [requests, setRequests] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [selectedConsentHistory, setSelectedConsentHistory] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isMutating, setIsMutating] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [actionBanner, setActionBanner] = useState("");

  const loadRequests = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const data = await listDataRequests({
        status: statusFilter,
        request_type: typeFilter,
      });
      setRequests(data.results || []);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to load data requests.");
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, typeFilter]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleInspectConsents = async (visitorId) => {
    setErrorMessage("");
    try {
      const history = await getConsentHistory(visitorId);
      setSelectedConsentHistory(history);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Could not load visitor consent history.");
    }
  };

  const handleResolve = async (requestId, nextStatus) => {
    setIsMutating(true);
    setErrorMessage("");
    setActionBanner("");
    try {
      await resolveDataRequest(requestId, { status: nextStatus });
      setActionBanner(`Data request updated to ${nextStatus}.`);
      await loadRequests();
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Could not update data request.");
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <div className="space-y-5">
      {isAuditor && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Auditor view is strictly read-only for compliance inspection.
        </div>
      )}

      {errorMessage && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorMessage}
        </div>
      )}

      {actionBanner && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {actionBanner}
        </div>
      )}

      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="dr-status-filter" className="mb-1 block text-xs font-medium text-slate-600">
              Status
            </label>
            <select
              id="dr-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">All statuses</option>
              <option value="PENDING">PENDING</option>
              <option value="IN_REVIEW">IN REVIEW</option>
              <option value="APPROVED">APPROVED</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="REJECTED">REJECTED</option>
            </select>
          </div>

          <div>
            <label htmlFor="dr-type-filter" className="mb-1 block text-xs font-medium text-slate-600">
              Request Type
            </label>
            <select
              id="dr-type-filter"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">All types</option>
              <option value="CORRECTION">CORRECTION</option>
              <option value="DELETION">DELETION</option>
              <option value="ACCESS_EXPORT">ACCESS EXPORT</option>
              <option value="CONSENT_WITHDRAWAL">CONSENT WITHDRAWAL</option>
            </select>
          </div>

          <Button variant="secondary" onClick={loadRequests} disabled={isLoading}>
            {isLoading ? "Refreshing..." : "Refresh"}
          </Button>
        </div>
      </Card>

      <Card title="Privacy & Data Requests">
        {isLoading ? (
          <p className="text-sm text-slate-500">Loading data requests...</p>
        ) : requests.length === 0 ? (
          <p className="text-sm text-slate-500">No data requests match the filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Visitor</th>
                  <th className="py-2 pr-3 font-medium">Type</th>
                  <th className="py-2 pr-3 font-medium">Reason</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">Created</th>
                  <th className="py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((req) => {
                  const isClosed = req.status === "COMPLETED" || req.status === "REJECTED";
                  return (
                    <tr key={req.id}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">
                        {req.visitor_name || req.visitor_id.slice(0, 8)}
                        <span className="block font-mono text-[11px] text-slate-400">
                          {req.visitor_status}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-slate-700">
                        {req.request_type}
                      </td>
                      <td className="max-w-xs py-2.5 pr-3 text-slate-700">{req.reason}</td>
                      <td className="py-2.5 pr-3">
                        <StatusBadge status={req.status} />
                      </td>
                      <td className="py-2.5 pr-3 text-slate-500">
                        {formatDateTime(req.created_at)}
                      </td>
                      <td className="py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            variant="secondary"
                            className="px-2.5 py-1 text-xs"
                            onClick={() => handleInspectConsents(req.visitor_id)}
                          >
                            Consent History
                          </Button>
                          {canResolve && !isClosed && (
                            <>
                              <Button
                                className="px-2.5 py-1 text-xs"
                                disabled={isMutating}
                                onClick={() => handleResolve(req.id, "COMPLETED")}
                              >
                                {req.request_type === "DELETION"
                                  ? "Complete & Anonymize"
                                  : "Complete"}
                              </Button>
                              <Button
                                variant="secondary"
                                className="border-rose-300 px-2.5 py-1 text-xs text-rose-700"
                                disabled={isMutating}
                                onClick={() => handleResolve(req.id, "REJECTED")}
                              >
                                Reject
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {selectedConsentHistory && (
        <Card title={`Consent History: ${selectedConsentHistory.visitor_name || selectedConsentHistory.visitor_id}`}>
          <div className="space-y-2 text-xs">
            {(selectedConsentHistory.history || []).map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2"
              >
                <span className="font-mono text-slate-700">{entry.consent_text_version}</span>
                <span>
                  Data: {entry.data_processing_consent ? "Yes" : "No"} | Voice:{" "}
                  {entry.voice_processing_consent ? "Yes" : "No"} | Photo:{" "}
                  {entry.photo_consent ? "Yes" : "No"}
                </span>
                <span className="text-slate-500">{formatDateTime(entry.consent_timestamp)}</span>
                <StatusBadge status={entry.is_active ? "ACTIVE" : "CANCELLED"} />
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
