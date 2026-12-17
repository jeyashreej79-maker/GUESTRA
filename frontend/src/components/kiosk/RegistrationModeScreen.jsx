import { KIOSK_COPY } from "../../utils/kioskCopy";
import { Button } from "../common";

export function RegistrationModeScreen({
  language = "en",
  onSelectVoice,
  onSelectManual,
  onSelectCamera,
  onSelectPdf,
  onBack,
}) {
  const copy = KIOSK_COPY[language] || KIOSK_COPY.en;

  return (
    <div className="space-y-6 rounded-3xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">
      <div className="space-y-2">
        <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
          {copy.chooseModeTitle}
        </h2>
        <p className="text-base text-slate-600">{copy.chooseModeSubtitle}</p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={onSelectVoice}
          className="flex min-h-[168px] flex-col justify-between rounded-2xl border-2 border-slate-900 bg-slate-900 p-6 text-left text-white transition hover:bg-slate-800 focus:outline-none focus:ring-4 focus:ring-slate-300"
        >
          <span className="inline-flex w-fit rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            EN / தமிழ்
          </span>
          <div className="mt-4 space-y-1.5">
            <p className="text-xl font-bold">{copy.voiceOptionTitle}</p>
            <p className="text-sm text-slate-200">{copy.voiceOptionDesc}</p>
          </div>
        </button>

        <button
          type="button"
          onClick={onSelectManual}
          className="flex min-h-[168px] flex-col justify-between rounded-2xl border-2 border-slate-300 bg-white p-6 text-left text-slate-900 transition hover:border-slate-900 hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-slate-200"
        >
          <span className="inline-flex w-fit rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            Touch Screen
          </span>
          <div className="mt-4 space-y-1.5">
            <p className="text-xl font-bold">{copy.manualOptionTitle}</p>
            <p className="text-sm text-slate-600">{copy.manualOptionDesc}</p>
          </div>
        </button>

        {onSelectCamera && (
          <button
            type="button"
            onClick={onSelectCamera}
            className="flex min-h-[168px] flex-col justify-between rounded-2xl border-2 border-sky-700 bg-sky-50 p-6 text-left text-sky-950 transition hover:bg-sky-100 focus:outline-none focus:ring-4 focus:ring-sky-200"
          >
            <span className="inline-flex w-fit rounded-full bg-sky-200/70 px-3 py-1 text-xs font-semibold text-sky-900">
              Camera + Gemini + Voice
            </span>
            <div className="mt-4 space-y-1.5">
              <p className="text-xl font-bold">{copy.cameraOptionTitle}</p>
              <p className="text-sm text-sky-900">{copy.cameraOptionDesc}</p>
            </div>
          </button>
        )}

        {onSelectPdf && (
          <button
            type="button"
            onClick={onSelectPdf}
            className="flex min-h-[168px] flex-col justify-between rounded-2xl border-2 border-blue-900 bg-blue-50 p-6 text-left text-blue-950 transition hover:bg-blue-100 focus:outline-none focus:ring-4 focus:ring-blue-200"
          >
            <span className="inline-flex w-fit rounded-full bg-blue-900 px-3 py-1 text-xs font-semibold text-white">
              PDF + Gemini + TTS
            </span>
            <div className="mt-4 space-y-1.5">
              <p className="text-xl font-bold">{copy.pdfOptionTitle}</p>
              <p className="text-sm text-blue-900">{copy.pdfOptionDesc}</p>
            </div>
          </button>
        )}
      </div>

      <div className="pt-2">
        <Button type="button" variant="secondary" onClick={onBack} className="min-h-[48px] px-6">
          {copy.backButton}
        </Button>
      </div>
    </div>
  );
}
