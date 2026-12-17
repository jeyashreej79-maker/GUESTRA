import { Button, Card } from "../common";
import { StatusBadge } from "../admin/StatusBadge";

export function ScanResult({
  result,
  onProceedToCheckIn,
  onReset,
}) {
  if (!result) return null;

  const isValid = Boolean(result.valid);
  const qrPass = result.qr_pass || null;

  return (
    <Card title="Scan Result">
      <div
        role="status"
        className={`rounded-2xl border p-4 text-sm ${
          isValid
            ? "border-emerald-300 bg-emerald-50 text-emerald-950"
            : "border-rose-300 bg-rose-50 text-rose-950"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-bold">
            {isValid ? "Valid Visitor QR Pass" : "QR Pass Rejected"}
          </p>
          <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-semibold">
            {result.reason}
          </span>
        </div>
        <p className="mt-1">{result.detail}</p>
      </div>

      {qrPass && (
        <div className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-3">
          <div>
            <span className="text-slate-500">Visitor</span>
            <p className="mt-0.5 font-semibold text-slate-900">{qrPass.visitor_name}</p>
          </div>
          <div>
            <span className="text-slate-500">Host</span>
            <p className="mt-0.5 font-semibold text-slate-900">{qrPass.host_name}</p>
          </div>
          <div>
            <span className="text-slate-500">Visit Status</span>
            <div className="mt-0.5">
              <StatusBadge status={result.visit_status || qrPass.visit_status} />
            </div>
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-3">
        {isValid && (result.visit_status || qrPass?.visit_status) === "APPROVED" && (
          <Button onClick={onProceedToCheckIn}>Proceed to Check-In Confirmation</Button>
        )}
        <Button variant="secondary" onClick={onReset}>
          Scan Another Pass
        </Button>
      </div>
    </Card>
  );
}
