import { KIOSK_COPY } from "../../utils/kioskCopy";
import { Button } from "../common";
import { VoiceAssistant } from "../voice";

export function VoiceRegistrationScreen({
  language = "en",
  onLanguageChange,
  initialFormData,
  initialFieldSources,
  onDetailsCollected,
  onSwitchToManual,
  onBack,
}) {
  const copy = KIOSK_COPY[language] || KIOSK_COPY.en;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{copy.voiceScreenTitle}</h2>
          <p className="mt-0.5 text-sm text-slate-600">{copy.voiceScreenSubtitle}</p>
        </div>
        <Button type="button" variant="secondary" onClick={onBack} className="min-h-[44px]">
          {copy.backButton}
        </Button>
      </div>

      <VoiceAssistant
        language={language}
        onLanguageChange={onLanguageChange}
        initialStepIndex={1}
        initialFormData={initialFormData}
        initialFieldSources={initialFieldSources}
        onDetailsCollected={onDetailsCollected}
        onSwitchToManualScreen={onSwitchToManual}
        hideHeader
      />
    </div>
  );
}
