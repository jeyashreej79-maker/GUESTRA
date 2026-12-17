import { KIOSK_COPY } from "../../utils/kioskCopy";
import { Button } from "../common";

export function ErrorScreen({
  language = "en",
  onRetry,
  onEditDetails,
  onStartOver,
}) {
  const copy = KIOSK_COPY[language] || KIOSK_COPY.en;

  return (
    <div
      role="alert"
      className="space-y-6 rounded-3xl border border-rose-200 bg-white p-8 shadow-sm sm:p-10"
    >
      <div className="space-y-2">
        <span className="inline-flex rounded-full bg-rose-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-rose-800">
          {copy.labBadge}
        </span>
        <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">{copy.errorTitle}</h2>
        <p className="text-base leading-relaxed text-slate-700">{copy.errorFriendlyBody}</p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        <p className="font-semibold text-slate-900">{copy.supportContactTitle}</p>
        <p className="mt-1">{copy.supportContactText}</p>
      </div>

      <div className="flex flex-wrap gap-3 pt-2">
        <Button type="button" onClick={onRetry} className="min-h-[52px] px-7 text-base">
          {copy.tryAgain}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={onEditDetails}
          className="min-h-[52px] px-6 text-base"
        >
          {copy.editDetails}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={onStartOver}
          className="min-h-[52px] px-6 text-base"
        >
          {copy.startOver}
        </Button>
      </div>
    </div>
  );
}
