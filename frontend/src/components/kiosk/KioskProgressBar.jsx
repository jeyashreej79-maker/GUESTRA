import { KIOSK_COPY, KIOSK_SCREENS } from "../../utils/kioskCopy";

const STAGE_INDEX_MAP = {
  [KIOSK_SCREENS.WELCOME]: 0,
  [KIOSK_SCREENS.MODE]: 1,
  [KIOSK_SCREENS.VOICE]: 2,
  [KIOSK_SCREENS.MANUAL]: 2,
  [KIOSK_SCREENS.CAMERA]: 2,
  [KIOSK_SCREENS.REVIEW]: 3,
  [KIOSK_SCREENS.CONSENT]: 4,
  [KIOSK_SCREENS.LOADING]: 5,
  [KIOSK_SCREENS.SUCCESS]: 5,
  [KIOSK_SCREENS.QR_PASS]: 5,
  [KIOSK_SCREENS.ERROR]: 4,
};

export function KioskProgressBar({ currentScreen, language = "en" }) {
  const copy = KIOSK_COPY[language] || KIOSK_COPY.en;
  const labels = copy.progressLabels;
  const activeIndex = STAGE_INDEX_MAP[currentScreen] ?? 0;
  const percent = Math.round(((activeIndex + 1) / labels.length) * 100);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700">
        <span>
          {labels[activeIndex]} ({activeIndex + 1}/{labels.length})
        </span>
        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-800">
          {copy.underTwoMinutes}
        </span>
      </div>

      <div
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Kiosk registration progress"
        className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
      >
        <div
          className="h-full rounded-full bg-slate-900 transition-all duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className="mt-2.5 grid grid-cols-6 gap-1 text-center">
        {labels.map((label, idx) => {
          const isCompleted = idx < activeIndex;
          const isCurrent = idx === activeIndex;
          return (
            <span
              key={label}
              className={`truncate text-[11px] font-medium ${
                isCurrent
                  ? "font-bold text-slate-900"
                  : isCompleted
                  ? "text-emerald-700"
                  : "text-slate-400"
              }`}
            >
              {label}
            </span>
          );
        })}
      </div>
    </div>
  );
}
