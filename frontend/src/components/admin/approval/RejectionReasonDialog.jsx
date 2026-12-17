import { useState } from "react";
import { Button } from "../../common";

export function RejectionReasonDialog({
  isOpen,
  visitorName,
  isSubmitting = false,
  errorMessage = "",
  onConfirmReject,
  onClose,
}) {
  const [reason, setReason] = useState("");
  const [localError, setLocalError] = useState("");

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setLocalError("Rejection reason is mandatory.");
      return;
    }
    setLocalError("");
    onConfirmReject(trimmed);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reject-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <h3 id="reject-dialog-title" className="text-lg font-bold text-slate-900">
          Rejection Reason Required
        </h3>
        <p className="mt-1 text-xs text-slate-600">
          Provide a mandatory reason for rejecting{" "}
          <span className="font-semibold text-slate-900">{visitorName}</span>. This will be recorded in the audit log.
        </p>

        {(localError || errorMessage) && (
          <div role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            {localError || errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="rejection-reason-textarea" className="mb-1 block text-xs font-semibold text-slate-700">
              Rejection Reason *
            </label>
            <textarea
              id="rejection-reason-textarea"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Host unavailable or incomplete verification..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="bg-rose-700 text-white hover:bg-rose-800"
            >
              {isSubmitting ? "Rejecting..." : "Confirm Rejection"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
