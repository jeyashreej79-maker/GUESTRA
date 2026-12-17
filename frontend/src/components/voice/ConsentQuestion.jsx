import { UI_COPY } from "../../utils/voicePrompts";
import { Button } from "../common";

export function ConsentQuestion({
  title,
  questionText,
  isRequired = false,
  selectedValue = null,
  language = "en",
  warningMessage = "",
  onAccept,
  onDecline,
  secondaryActionLabel = "",
  onSecondaryAction = null,
}) {
  const copy = UI_COPY[language] || UI_COPY.en;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            isRequired
              ? "bg-amber-100 text-amber-800"
              : "bg-slate-100 text-slate-700"
          }`}
        >
          {isRequired ? copy.requiredTag : copy.optionalTag}
        </span>
      </div>

      <p className="mb-5 text-sm leading-relaxed text-slate-700">{questionText}</p>

      {warningMessage && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
        >
          {warningMessage}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          onClick={onAccept}
          variant={selectedValue === true ? "primary" : "primary"}
        >
          {copy.acceptButton}
        </Button>
        <Button type="button" variant="secondary" onClick={onDecline}>
          {copy.declineButton}
        </Button>
        {secondaryActionLabel && onSecondaryAction && (
          <Button type="button" variant="secondary" onClick={onSecondaryAction}>
            {secondaryActionLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
