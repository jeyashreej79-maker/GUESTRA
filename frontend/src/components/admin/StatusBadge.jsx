const STATUS_STYLES = {
  PENDING: "bg-amber-100 text-amber-800 border-amber-200",
  APPROVED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  REJECTED: "bg-rose-100 text-rose-800 border-rose-200",
  CHECKED_IN: "bg-sky-100 text-sky-800 border-sky-200",
  CHECKED_OUT: "bg-slate-200 text-slate-800 border-slate-300",
  CANCELLED: "bg-slate-100 text-slate-600 border-slate-200",
  EXPIRED: "bg-orange-100 text-orange-800 border-orange-200",
  ACTIVE: "bg-emerald-100 text-emerald-800 border-emerald-200",
  USED: "bg-slate-200 text-slate-700 border-slate-300",
};

export function StatusBadge({ status }) {
  const normalized = (status || "").toUpperCase();
  const style = STATUS_STYLES[normalized] || "bg-slate-100 text-slate-700 border-slate-200";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style}`}
    >
      {normalized.replaceAll("_", " ") || "UNKNOWN"}
    </span>
  );
}
