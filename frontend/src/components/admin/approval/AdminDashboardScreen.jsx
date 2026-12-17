import { Button, Card } from "../../common";
import { StatusBadge } from "../StatusBadge";

export function AdminDashboardScreen({
  pendingItems = [],
  historyItems = [],
  isLoading = false,
  onOpenPendingList,
  onOpenHistory,
  onInspectVisitor,
  onNavigateTab,
}) {
  const approvedCount = historyItems.filter((item) =>
    ["APPROVED", "CHECKED_IN", "CHECKED_OUT"].includes(item.visit?.status)
  ).length;
  const rejectedCount = historyItems.filter(
    (item) => item.visit?.status === "REJECTED"
  ).length;
  const geminiPendingCount = pendingItems.filter((item) => item.has_gemini_extracted).length;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-xs font-medium text-slate-500">Pending Approvals</p>
          <p className="mt-1 text-3xl font-bold text-amber-700">{pendingItems.length}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-slate-500">Approved Visits</p>
          <p className="mt-1 text-3xl font-bold text-emerald-700">{approvedCount}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-slate-500">Rejected Visits</p>
          <p className="mt-1 text-3xl font-bold text-rose-700">{rejectedCount}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-slate-500">Pending w/ Gemini Fields</p>
          <p className="mt-1 text-3xl font-bold text-indigo-700">{geminiPendingCount}</p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <Card title="Awaiting Admin Decision">
            {isLoading ? (
              <p className="text-sm text-slate-500">Loading dashboard...</p>
            ) : pendingItems.length === 0 ? (
              <p className="text-sm text-slate-500">All pending visitor requests have been reviewed.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {pendingItems.slice(0, 5).map((item) => (
                  <li key={item.visit_id || item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {item.visitor?.full_name}
                      </p>
                      <p className="text-xs text-slate-600">
                        {item.visitor?.organization || "Independent"} • Host: {item.visitor?.host_name}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <StatusBadge status={item.visit?.status || "PENDING"} />
                        {item.has_gemini_extracted && (
                          <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-800">
                            Gemini Extracted
                          </span>
                        )}
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      className="px-3 py-1.5 text-xs"
                      onClick={() => onInspectVisitor(item.visitor_id, item.visit_id)}
                    >
                      Review Visitor
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={onOpenPendingList}>Open Pending Visitor List</Button>
              <Button variant="secondary" onClick={onOpenHistory}>
                View Approval History
              </Button>
            </div>
          </Card>
        </div>

        <div className="lg:col-span-5">
          <Card title="Quick Admin Tools">
            <div className="grid gap-2.5">
              <Button variant="secondary" onClick={onOpenPendingList}>
                Pending Visitor Queue ({pendingItems.length})
              </Button>
              <Button variant="secondary" onClick={onOpenHistory}>
                Approval & Rejection History
              </Button>
              <Button variant="secondary" onClick={() => onNavigateTab?.("qr")}>
                QR Verification & Gate Check-In
              </Button>
              <Button variant="secondary" onClick={() => onNavigateTab?.("reports")}>
                Reports & CSV/PDF Exports
              </Button>
              <Button variant="secondary" onClick={() => onNavigateTab?.("privacy")}>
                Privacy & Data Requests
              </Button>
              <Button variant="secondary" onClick={() => onNavigateTab?.("audit")}>
                Security Audit Logs
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
