import { useState } from "react";
import { Button, Card } from "../../common";
import { StatusBadge } from "../StatusBadge";

export function ApproveVisitorScreen({
  detail,
  isSubmitting = false,
  errorMessage = "",
  approvedResult = null,
  onConfirmApprove,
  onCancel,
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [expiresHours, setExpiresHours] = useState(12);
  const [followUpNotes, setFollowUpNotes] = useState(detail?.visit?.follow_up_notes || "");
  const [localError, setLocalError] = useState("");

  if (!detail) return null;
  const { visitor, visit, consent_status: consent, gemini_extracted_fields: geminiFields = [] } = detail;

  const handleSubmit = (e) => {
    e.preventDefault();
    setLocalError("");
    if (!confirmed) {
      setLocalError("Please check the confirmation box before final approval.");
      return;
    }
    onConfirmApprove({
      confirm: true,
      issue_qr: true,
      expires_hours: Number(expiresHours) || 12,
      follow_up_notes: followUpNotes,
    });
  };

  return (
    <Card title="Approve Visitor">
      {approvedResult ? (
        <div className="space-y-4">
          <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
            <p className="font-bold">Visitor Approved & QR Pass Generated</p>
            <p className="mt-1">
              {approvedResult.visitor?.full_name} has been approved and logged in the audit trail.
            </p>
          </div>

          {approvedResult.issued_qr_pass && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <p className="font-semibold text-slate-900">Generated Signed QR Pass Token</p>
              <p className="mt-2 break-all rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-slate-900">
                {approvedResult.issued_qr_pass.secure_token}
              </p>
            </div>
          )}

          <Button onClick={onCancel}>Return to Pending List</Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {(localError || errorMessage) && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              {localError || errorMessage}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-slate-900">{visitor?.full_name}</p>
              <StatusBadge status={visit?.status} />
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Host: {visitor?.host_name} • Purpose: {visit?.purpose}
            </p>
            <p className="mt-2 text-xs text-slate-700">
              Consent Status:{" "}
              <strong>
                Data={consent?.data_processing_consent ? "Yes" : "No"} | Voice=
                {consent?.voice_processing_consent ? "Yes" : "No"} | Photo=
                {consent?.photo_consent ? "Yes" : "No"}
              </strong>
            </p>
            {geminiFields.length > 0 && (
              <p className="mt-1 text-xs text-indigo-800">
                Gemini-extracted fields reviewed: {geminiFields.join(", ")}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="approve-qr-hours" className="mb-1 block text-xs font-semibold text-slate-700">
                QR Pass Validity (hours)
              </label>
              <input
                id="approve-qr-hours"
                type="number"
                min={1}
                max={168}
                value={expiresHours}
                onChange={(e) => setExpiresHours(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="approve-notes" className="mb-1 block text-xs font-semibold text-slate-700">
                Approval Notes (optional)
              </label>
              <input
                id="approve-notes"
                type="text"
                value={followUpNotes}
                onChange={(e) => setFollowUpNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300"
            />
            <span>
              I confirm I have verified the visitor details, consent status, and Gemini-extracted fields, and authorize generating a QR pass upon approval.
            </span>
          </label>

          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={isSubmitting || !detail.can_approve}>
              {isSubmitting ? "Approving..." : "Confirm Final Approval & Generate QR"}
            </Button>
            <Button type="button" variant="secondary" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
