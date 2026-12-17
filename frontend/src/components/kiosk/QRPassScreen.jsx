import { KIOSK_COPY } from "../../utils/kioskCopy";
import { StatusBadge } from "../admin/StatusBadge";
import { Button } from "../common";

function buildMatrixCells(seedText = "GUESTRA") {
  const size = 11;
  const cells = [];
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const isCorner =
        (r < 3 && c < 3) || (r < 3 && c >= size - 3) || (r >= size - 3 && c < 3);
      const bit = isCorner || ((hash >>> ((r * size + c) % 24)) ^ (r * 7 + c * 13)) % 2 === 0;
      if (bit) {
        cells.push({ x: c * 12 + 8, y: r * 12 + 8, key: `${r}-${c}` });
      }
    }
  }
  return cells;
}

export function QRPassScreen({
  language = "en",
  registrationResult,
  onBackToSummary,
  onDone,
}) {
  const copy = KIOSK_COPY[language] || KIOSK_COPY.en;
  const visitor = registrationResult?.visitor || {};
  const visit = registrationResult?.visit || {};
  const qrPass = registrationResult?.qr_pass || null;
  const hasActiveQr = Boolean(qrPass?.secure_token);
  const seed = qrPass?.secure_token || visitor.id || visit.id || "GUESTRA-PASS";
  const cells = buildMatrixCells(seed);

  return (
    <div className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">{copy.qrScreenTitle}</h2>
          <p className="mt-1 text-base text-slate-600">{copy.qrScreenSubtitle}</p>
        </div>
        <StatusBadge status={visit.status || "PENDING"} />
      </div>

      <div className="grid items-center gap-6 rounded-2xl border border-slate-200 bg-slate-50 p-6 sm:grid-cols-12">
        <div className="flex justify-center sm:col-span-5">
          <div className="rounded-2xl border border-slate-300 bg-white p-4 shadow-sm">
            <svg
              role="img"
              aria-label="Visitor QR Pass Graphic"
              width="148"
              height="148"
              viewBox="0 0 148 148"
              className={hasActiveQr ? "text-slate-900" : "text-slate-400"}
            >
              <rect width="148" height="148" fill="white" />
              {cells.map((cell) => (
                <rect
                  key={cell.key}
                  x={cell.x}
                  y={cell.y}
                  width="10"
                  height="10"
                  rx="1.5"
                  fill="currentColor"
                />
              ))}
            </svg>
          </div>
        </div>

        <div className="space-y-3 sm:col-span-7">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {copy.visitorRefLabel}
            </p>
            <p className="mt-0.5 break-all font-mono text-sm font-bold text-slate-900">
              {visitor.id || visit.id || "—"}
            </p>
          </div>

          <div className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <span className="text-xs text-slate-500">Guest</span>
              <p className="font-semibold text-slate-900">{visitor.full_name || "Guest"}</p>
            </div>
            <div>
              <span className="text-xs text-slate-500">Host</span>
              <p className="font-semibold text-slate-900">{visitor.host_name || "iGrid Lab"}</p>
            </div>
          </div>

          <p className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
            {hasActiveQr ? copy.qrReadyNote : copy.qrPendingNote}
          </p>

          {hasActiveQr && (
            <p className="break-all rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 font-mono text-[11px] text-emerald-950">
              {qrPass.secure_token}
            </p>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-bold text-slate-900">{copy.checkInInstructionsTitle}</h3>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-700">
          {copy.checkInInstructions.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>

      <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
        <p className="font-bold">{copy.supportContactTitle}</p>
        <p className="mt-1">{copy.supportContactText}</p>
      </div>

      <div className="flex flex-wrap justify-between gap-3 pt-2">
        <Button
          type="button"
          variant="secondary"
          onClick={onBackToSummary}
          className="min-h-[52px] px-6 text-base"
        >
          {copy.backToSummary}
        </Button>
        <Button type="button" onClick={onDone} className="min-h-[52px] px-7 text-base">
          {copy.doneReset}
        </Button>
      </div>
    </div>
  );
}
