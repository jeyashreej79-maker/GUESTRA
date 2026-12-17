import { useState } from "react";
import { KIOSK_COPY } from "../../utils/kioskCopy";
import { STEP_PROMPTS, UI_COPY } from "../../utils/voicePrompts";
import { Button } from "../common";

export function ConsentScreen({
  language = "en",
  consents,
  voiceUsed = false,
  onUpdateConsent,
  onSubmit,
  onSubmitAsTypedOnly,
  onBack,
}) {
  const kioskCopy = KIOSK_COPY[language] || KIOSK_COPY.en;
  const copy = UI_COPY[language] || UI_COPY.en;
  const prompts = STEP_PROMPTS[language] || STEP_PROMPTS.en;

  const [validationError, setValidationError] = useState("");
  const [voiceDeclinedWarning, setVoiceDeclinedWarning] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    setValidationError("");
    setVoiceDeclinedWarning(false);

    if (!consents.data_processing_consent) {
      setValidationError(prompts.consent_data);
      return;
    }

    if (voiceUsed && !consents.voice_processing_consent) {
      setVoiceDeclinedWarning(true);
      return;
    }

    onSubmit();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
    >
      <div>
        <h2 className="text-2xl font-bold text-slate-900">{kioskCopy.consentTitle}</h2>
        <p className="mt-1 text-base text-slate-600">{kioskCopy.consentSubtitle}</p>
      </div>

      {validationError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {validationError}
        </div>
      )}

      {voiceDeclinedWarning && (
        <div role="alert" className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <p>{kioskCopy.voiceDeclinedSwitchNotice}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={onSubmitAsTypedOnly}
            className="min-h-[44px]"
          >
            {kioskCopy.submitAsTypedButton}
          </Button>
        </div>
      )}

      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
          <label className="flex cursor-pointer items-start gap-3.5 text-base text-slate-900">
            <input
              type="checkbox"
              checked={Boolean(consents.data_processing_consent)}
              onChange={(e) => {
                setValidationError("");
                onUpdateConsent("data_processing_consent", e.target.checked);
              }}
              className="mt-1 h-5 w-5 rounded border-slate-300"
            />
            <span>
              <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-rose-700">
                {copy.stepTitles.consent_data} • {copy.requiredTag}
              </span>
              <span className="text-sm leading-relaxed text-slate-800 sm:text-base">
                {prompts.consent_data}
              </span>
            </span>
          </label>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
          <label className="flex cursor-pointer items-start gap-3.5 text-base text-slate-900">
            <input
              type="checkbox"
              checked={Boolean(consents.voice_processing_consent)}
              onChange={(e) => {
                setVoiceDeclinedWarning(false);
                onUpdateConsent("voice_processing_consent", e.target.checked);
              }}
              className="mt-1 h-5 w-5 rounded border-slate-300"
            />
            <span>
              <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">
                {copy.stepTitles.consent_voice} •{" "}
                {voiceUsed ? copy.requiredTag : copy.optionalTag}
              </span>
              <span className="text-sm leading-relaxed text-slate-800 sm:text-base">
                {prompts.consent_voice}
              </span>
            </span>
          </label>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
          <label className="flex cursor-pointer items-start gap-3.5 text-base text-slate-900">
            <input
              type="checkbox"
              checked={Boolean(consents.photo_consent)}
              onChange={(e) => onUpdateConsent("photo_consent", e.target.checked)}
              className="mt-1 h-5 w-5 rounded border-slate-300"
            />
            <span>
              <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">
                {copy.stepTitles.consent_photo} • {copy.optionalTag}
              </span>
              <span className="text-sm leading-relaxed text-slate-800 sm:text-base">
                {prompts.consent_photo}
              </span>
            </span>
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <Button type="button" variant="secondary" onClick={onBack} className="min-h-[52px] px-6 text-base">
          {kioskCopy.backButton}
        </Button>
        <Button type="submit" className="min-h-[52px] px-8 text-base">
          {kioskCopy.completeRegistration}
        </Button>
      </div>
    </form>
  );
}
