import { CAMERA_COPY, CAMERA_STATUS } from "../../utils/cameraCopy";

const STATUS_STYLES = {
  [CAMERA_STATUS.STARTING]: "border-sky-200 bg-sky-50 text-sky-900",
  [CAMERA_STATUS.ACTIVE]: "border-emerald-200 bg-emerald-50 text-emerald-900",
  [CAMERA_STATUS.DENIED]: "border-rose-200 bg-rose-50 text-rose-900",
  [CAMERA_STATUS.DISCONNECTED]: "border-rose-200 bg-rose-50 text-rose-900",
  [CAMERA_STATUS.UNAVAILABLE]: "border-amber-200 bg-amber-50 text-amber-950",
};

export function CameraPermissionStatus({ status = CAMERA_STATUS.STARTING, language = "en" }) {
  const copy = CAMERA_COPY[language] || CAMERA_COPY.en;
  const label = copy.statuses[status] || copy.statuses.starting;
  const helpText = copy.statusHelp[status] || copy.statusHelp.starting;
  const styleClass = STATUS_STYLES[status] || STATUS_STYLES[CAMERA_STATUS.STARTING];

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-2xl border p-4 ${styleClass}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-bold">{label}</span>
        <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide">
          {status}
        </span>
      </div>
      <p className="mt-1 text-xs leading-relaxed opacity-90">{helpText}</p>
    </div>
  );
}
