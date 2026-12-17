import { useCallback, useEffect, useState } from "react";
import { listAuditLogs } from "../../services/adminService";
import { Button, Card } from "../common";

function formatDateTime(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

export function AuditLogsPanel() {
  const [logs, setLogs] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const loadLogs = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const data = await listAuditLogs({
        search: searchQuery,
        entity_type: entityFilter,
      });
      setLogs(data.results || []);
      setTotalCount(data.count ?? 0);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to load audit logs.");
    } finally {
      setIsLoading(false);
    }
  }, [searchQuery, entityFilter]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-4">
      {errorMessage && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorMessage}
        </div>
      )}

      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <label htmlFor="audit-search" className="mb-1 block text-xs font-medium text-slate-600">
              Search action, actor, or entity ID
            </label>
            <input
              id="audit-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="e.g. VISIT_APPROVED or admin"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="audit-entity" className="mb-1 block text-xs font-medium text-slate-600">
              Entity Type
            </label>
            <select
              id="audit-entity"
              value={entityFilter}
              onChange={(e) => setEntityFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">All entities</option>
              <option value="User">User</option>
              <option value="Visitor">Visitor</option>
              <option value="Visit">Visit</option>
              <option value="QRPass">QRPass</option>
              <option value="Report">Report</option>
            </select>
          </div>

          <Button variant="secondary" onClick={loadLogs} disabled={isLoading}>
            {isLoading ? "Refreshing..." : `Refresh (${totalCount})`}
          </Button>
        </div>
      </Card>

      <Card title="Immutable Security & Compliance Audit Log">
        {isLoading ? (
          <p className="text-sm text-slate-500">Loading audit logs...</p>
        ) : logs.length === 0 ? (
          <p className="text-sm text-slate-500">No audit log entries match the filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Timestamp</th>
                  <th className="py-2 pr-3 font-medium">Action</th>
                  <th className="py-2 pr-3 font-medium">Actor</th>
                  <th className="py-2 pr-3 font-medium">Entity</th>
                  <th className="py-2 pr-3 font-medium">IP</th>
                  <th className="py-2 font-medium">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="whitespace-nowrap py-2.5 pr-3 text-slate-600">
                      {formatDateTime(entry.created_at)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">
                      {entry.action}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700">
                      {entry.actor_username}
                      {entry.actor_role ? (
                        <span className="ml-1 text-[11px] text-slate-400">
                          ({entry.actor_role})
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-600">
                      {entry.entity_type}:{entry.entity_id ? entry.entity_id.slice(0, 8) : "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-500">{entry.ip_address || "—"}</td>
                    <td className="max-w-xs truncate py-2.5 font-mono text-[11px] text-slate-500">
                      {JSON.stringify(entry.metadata || {})}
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
