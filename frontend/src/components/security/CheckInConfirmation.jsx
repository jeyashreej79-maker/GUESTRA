import { Button, Card } from "../common";
import { StatusBadge } from "../admin/StatusBadge";
import { GuestArrivalWelcomePanel } from "./GuestArrivalWelcomePanel";

function formatDateTime(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

export function CheckInConfirmation({
  scanResult,
  scannedToken,
  checkedInResult = null,
  isSubmitting = false,
  errorMessage = "",
  onConfirmCheckIn,
  onProceedToCheckOut,
  onCancel,
}) {
  const qrPass = scanResult?.qr_pass || checkedInResult?.qr_pass || {};

  return (
    <Card title="Check-In Confirmation">
      {errorMessage && (
        <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {errorMessage}
        </div>
      )}

      {checkedInResult ? (
        <div className="space-y-4">
          <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold">Visitor Checked In</p>
              <StatusBadge status={checkedInResult.visit_status} />
            </div>
            <p className="mt-1">
              {checkedInResult.visitor_name} checked in at{" "}
              {formatDateTime(checkedInResult.check_in_time)}.
            </p>
          </div>

          {checkedInResult.guest_arrival_profile && (
            <GuestArrivalWelcomePanel arrivalProfile={checkedInResult.guest_arrival_profile} />
          )}

          <div className="flex flex-wrap gap-3">
            {onProceedToCheckOut && (
              <Button variant="secondary" onClick={() => onProceedToCheckOut(checkedInResult)}>
                Open Check-Out Confirmation
              </Button>
            )}
            <Button onClick={onCancel}>Scan Next Visitor</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <p className="text-sm font-bold text-slate-900">{qrPass.visitor_name}</p>
            <p className="mt-1 text-slate-600">
              Host: {qrPass.host_name} • Purpose: {qrPass.visit_purpose}
            </p>
            <p className="mt-2 font-medium text-slate-700">
              Transition: <span className="font-mono">APPROVED → CHECKED_IN</span> (single-use QR pass)
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button
              onClick={() =>
                onConfirmCheckIn({
                  token: scannedToken,
                  visitId: scanResult?.visit_id || qrPass.visit,
                })
              }
              disabled={isSubmitting}
            >
              {isSubmitting ? "Checking In..." : "Confirm Check-In"}
            </Button>
            <Button variant="secondary" onClick={onCancel} disabled={isSubmitting}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
