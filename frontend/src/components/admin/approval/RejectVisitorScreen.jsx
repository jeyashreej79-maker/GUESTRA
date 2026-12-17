import { useState } from "react";
import { Button, Card } from "../../common";
import { StatusBadge } from "../StatusBadge";
import { RejectionReasonDialog } from "./RejectionReasonDialog";

export function RejectVisitorScreen({
  detail,
  isSubmitting = false,
  errorMessage = "",
  rejectedResult = null,
  onConfirmReject,
  onCancel,
}) {
  const [dialogOpen, setDialogOpen] = useState(true);

  if (!detail) return null;
  const { visitor, visit } = detail;

  return (
    <Card title="Reject Visitor">
      {rejectedResult ? (
        <div className="space-y-4">
          <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-bold">Visitor Request Rejected</p>
            <p className="mt-1">
              {rejectedResult.visitor?.full_name} was rejected and logged in the audit trail. No QR pass was generated.
            </p>
          </div>
          <Button onClick={onCancel}>Return to Pending List</Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-slate-900">{visitor?.full_name}</p>
              <StatusBadge status={visit?.status} />
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Host: {visitor?.host_name} • Purpose: {visit?.purpose}
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button
              variant="secondary"
              className="border-rose-300 text-rose-700 hover:bg-rose-50"
              onClick={() => setDialogOpen(true)}
            >
              Enter Rejection Reason
            </Button>
            <Button variant="secondary" onClick={onCancel}>
              Back
            </Button>
          </div>

          <RejectionReasonDialog
            isOpen={dialogOpen}
            visitorName={visitor?.full_name}
            isSubmitting={isSubmitting}
            errorMessage={errorMessage}
            onConfirmReject={onConfirmReject}
            onClose={() => setDialogOpen(false)}
          />
        </div>
      )}
    </Card>
  );
}
