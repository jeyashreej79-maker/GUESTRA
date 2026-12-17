import { Button, Card } from "../../common";
import { StatusBadge } from "../StatusBadge";

function formatDateTime(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

export function ApprovalHistoryScreen({
  items = [],
  statusFilter = "",
  onStatusFilterChange,
  onRefresh,
  isLoading = false,
  onInspect,
  onBackToDashboard,
}) {
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <label htmlFor="history-status-filter" className="mb-1 block text-xs font-medium text-slate-600">
              Decision Status
            </label>
            <select
              id="history-status-filter"
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">All decisions</option>
              <option value="APPROVED">APPROVED</option>
              <option value="REJECTED">REJECTED</option>
              <option value="CHECKED_IN">CHECKED IN</option>
              <option value="CHECKED_OUT">CHECKED OUT</option>
            </select>
          </div>

          <div className="flex gap-2">
            <Button variant="secondary" onClick={onRefresh} disabled={isLoading}>
              {isLoading ? "Refreshing..." : `Refresh (${items.length})`}
            </Button>
            <Button variant="secondary" onClick={onBackToDashboard}>
              Dashboard
            </Button>
          </div>
        </div>
      </Card>

      <Card title="Approval History">
        {isLoading ? (
          <p className="text-sm text-slate-500">Loading approval history...</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-slate-500">No approval or rejection history found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Visitor</th>
                  <th className="py-2 pr-3 font-medium">Host</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">Reviewed By</th>
                  <th className="py-2 pr-3 font-medium">Decision Time</th>
                  <th className="py-2 pr-3 font-medium">Notes / QR</th>
                  <th className="py-2 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.visit_id || item.id}>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">
                      {item.visitor?.full_name}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700">{item.visitor?.host_name}</td>
                    <td className="py-2.5 pr-3">
                      <StatusBadge status={item.visit?.status} />
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700">{item.decision_actor || "—"}</td>
                    <td className="py-2.5 pr-3 text-slate-500">
                      {formatDateTime(item.decision_at)}
                    </td>
                    <td className="max-w-xs py-2.5 pr-3 text-slate-600">
                      {item.rejection_reason
                        ? `Rejected: ${item.rejection_reason}`
                        : item.qr_pass
                        ? `QR: ${item.qr_pass.token_preview}`
                        : "—"}
                    </td>
                    <td className="py-2.5">
                      <Button
                        variant="secondary"
                        className="px-2.5 py-1 text-xs"
                        onClick={() => onInspect(item.visitor_id, item.visit_id)}
                      >
                        Detail
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
