import { useState } from "react";
import { Button, Card } from "../common";
import { StatusBadge } from "../admin/StatusBadge";

function formatDateTime(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

export function CheckOutConfirmation({
  visitSummary,
  checkedOutResult = null,
  isSubmitting = false,
  errorMessage = "",
  onConfirmCheckOut,
  onDone,
}) {
  const [notes, setNotes] = useState("");

  if (!visitSummary && !checkedOutResult) return null;

  return (
    <Card title="Check-Out Confirmation">
      {errorMessage && (
        <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {errorMessage}
        </div>
      )}

      {checkedOutResult ? (
        <div className="space-y-4">
          <div role="status" className="rounded-xl border border-slate-300 bg-slate-50 p-4 text-sm text-slate-900">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold">Visitor Checked Out</p>
              <StatusBadge status={checkedOutResult.visit_status} />
            </div>
            <p className="mt-1">
              {checkedOutResult.visitor_name} checked out at{" "}
              {formatDateTime(checkedOutResult.check_out_time)}.
            </p>
          </div>
          <Button onClick={onDone}>Done</Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <p className="text-sm font-bold text-slate-900">
              {visitSummary.visitor_name || visitSummary.visitor?.full_name}
            </p>
            <p className="mt-1 text-slate-600">
              Host: {visitSummary.host_name || visitSummary.visitor?.host_name} • Checked in:{" "}
              {formatDateTime(visitSummary.check_in_time)}
            </p>
            <p className="mt-2 font-medium text-slate-700">
              Transition: <span className="font-mono">CHECKED_IN → CHECKED_OUT</span>
            </p>
          </div>

          <div>
            <label htmlFor="checkout-notes-input" className="mb-1 block text-xs font-semibold text-slate-700">
              Badge Return / Gate Notes (optional)
            </label>
            <input
              id="checkout-notes-input"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Visitor badge returned at front gate"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <Button
              onClick={() =>
                onConfirmCheckOut({
                  visitId: visitSummary.visit_id || visitSummary.id,
                  followUpNotes: notes,
                })
              }
              disabled={isSubmitting}
            >
              {isSubmitting ? "Checking Out..." : "Confirm Check-Out"}
            </Button>
            <Button variant="secondary" onClick={onDone} disabled={isSubmitting}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
