import { VOICE_STEPS } from "../../types/voiceAssistant";
import { UI_COPY } from "../../utils/voicePrompts";

export function ProgressStepper({ currentStep, language }) {
  const copy = UI_COPY[language] || UI_COPY.en;
  const totalSteps = VOICE_STEPS.length;
  const currentIndex = Math.max(0, VOICE_STEPS.indexOf(currentStep));
  const percent = Math.round(((currentIndex + 1) / totalSteps) * 100);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4" aria-label="Registration progress">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-600">
        <span>
          Step {currentIndex + 1} / {totalSteps}:{" "}
          <strong className="text-slate-900">
            {copy.stepTitles[currentStep] || currentStep}
          </strong>
        </span>
        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-700">
          {copy.targetTimeBadge}
        </span>
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full bg-slate-900 transition-all duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
