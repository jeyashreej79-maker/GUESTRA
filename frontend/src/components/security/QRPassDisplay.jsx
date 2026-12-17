import { Button, Card } from "../common";
import { StatusBadge } from "../admin/StatusBadge";

function buildPassMatrix(token = "") {
  const size = 11;
  const cells = [];
  let hash = 2166136261;
  const source = token || "GUESTRA";
  for (let i = 0; i < source.length; i += 1) {
    hash ^= source.charCodeAt(i);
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

function formatDateTime(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

export function QRPassDisplay({
  qrPass,
  canGenerate = false,
  canDownload = false,
  isGenerating = false,
  onGenerate,
  onDownload,
}) {
  const token = qrPass?.secure_token || "";
  const passState = qrPass?.is_used
    ? "USED"
    : qrPass?.is_expired
    ? "EXPIRED"
    : qrPass
    ? "ACTIVE"
    : "PENDING";
  const cells = buildPassMatrix(token || qrPass?.id || "GUESTRA");

  return (
    <Card title="QR Visitor Pass">
      <div className="grid items-center gap-5 sm:grid-cols-12">
        <div className="flex justify-center sm:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <svg
              role="img"
              aria-label="QR Pass Matrix"
              width="148"
              height="148"
              viewBox="0 0 148 148"
              className={passState === "ACTIVE" ? "text-slate-900" : "text-slate-400"}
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

        <div className="space-y-3 text-xs sm:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-slate-900">
                {qrPass?.visitor_name || "Approved Visitor Pass"}
              </p>
              <p className="text-slate-600">
                Host: {qrPass?.host_name || "—"} • Visit Status:{" "}
                <span className="font-semibold">{qrPass?.visit_status || "APPROVED"}</span>
              </p>
            </div>
            <StatusBadge status={passState} />
          </div>

          <div className="grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
            <div>
              <span className="text-slate-500">Issued At</span>
              <p className="font-medium text-slate-800">{formatDateTime(qrPass?.issued_at)}</p>
            </div>
            <div>
              <span className="text-slate-500">Expires At</span>
              <p className="font-medium text-slate-800">{formatDateTime(qrPass?.expires_at)}</p>
            </div>
          </div>

          {token ? (
            <div>
              <span className="text-slate-500">Signed Opaque Pass Token (No PII embedded)</span>
              <p className="mt-1 break-all rounded-lg border border-emerald-200 bg-emerald-50 p-2 font-mono text-[11px] text-emerald-950">
                {token}
              </p>
            </div>
          ) : qrPass?.token_preview ? (
            <p className="font-mono text-slate-600">Token preview: {qrPass.token_preview}</p>
          ) : null}

          {(canGenerate || canDownload) && (
            <div className="flex flex-wrap gap-2 pt-1">
              {canGenerate && onGenerate && (
                <Button onClick={onGenerate} disabled={isGenerating} className="px-3 py-1.5 text-xs">
                  {isGenerating ? "Generating..." : "Generate QR Pass"}
                </Button>
              )}
              {canDownload && qrPass && !qrPass.is_used && onDownload && (
                <Button variant="secondary" onClick={onDownload} className="px-3 py-1.5 text-xs">
                  Download PDF Pass
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
