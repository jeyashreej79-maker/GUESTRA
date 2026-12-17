import { Button, Card } from "../../common";
import { StatusBadge } from "../StatusBadge";

export function PendingVisitorListScreen({
  items = [],
  searchQuery = "",
  onSearchChange,
  onRefresh,
  isLoading = false,
  onInspect,
  onStartApprove,
  onStartReject,
  onBackToDashboard,
}) {
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-[220px] flex-1">
            <label htmlFor="pending-search" className="mb-1 block text-xs font-medium text-slate-600">
              Search pending visitors
            </label>
            <input
              id="pending-search"
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Name, organization, host, or purpose..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={onRefresh} disabled={isLoading}>
              {isLoading ? "Refreshing..." : `Refresh (${items.length})`}
            </Button>
            <Button variant="secondary" onClick={onBackToDashboard}>
              Dashboard
            </Button>
          </div>
        </div>
      </Card>

      <Card title="Pending Visitor List">
        {isLoading ? (
          <p className="text-sm text-slate-500">Loading pending visitors...</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-slate-500">No pending visitors waiting for approval.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((item) => (
              <li
                key={item.visit_id || item.id}
                className="flex flex-wrap items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-base font-semibold text-slate-900">
                      {item.visitor?.full_name}
                    </p>
                    <StatusBadge status={item.visit?.status || "PENDING"} />
                    {item.consent_status?.data_processing_consent ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                        Consent Verified
                      </span>
                    ) : (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                        Consent Missing
                      </span>
                    )}
                    {item.has_gemini_extracted && (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-800">
                        Gemini Extracted ({item.gemini_extracted_fields.length})
                      </span>
                    )}
                    {item.possible_duplicates?.length > 0 && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                        Possible Duplicate
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">
                    {item.visitor?.organization || "Independent"} • Host: {item.visitor?.host_name} •{" "}
                    {item.visitor?.email || item.visitor?.phone || "No contact"}
                  </p>
                  <p className="text-sm text-slate-800">{item.visit?.purpose}</p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    className="px-3 py-1.5 text-xs"
                    onClick={() => onInspect(item.visitor_id, item.visit_id)}
                  >
                    View Details
                  </Button>
                  <Button
                    className="px-3 py-1.5 text-xs"
                    disabled={!item.can_approve}
                    onClick={() => onStartApprove(item.visitor_id, item.visit_id)}
                  >
                    Approve
                  </Button>
                  <Button
                    variant="secondary"
                    className="border-rose-300 px-3 py-1.5 text-xs text-rose-700 hover:bg-rose-50"
                    disabled={!item.can_reject}
                    onClick={() => onStartReject(item.visitor_id, item.visit_id)}
                  >
                    Reject
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
