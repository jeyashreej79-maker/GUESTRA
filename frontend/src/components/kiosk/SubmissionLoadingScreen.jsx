import { KIOSK_COPY } from "../../utils/kioskCopy";

export function SubmissionLoadingScreen({ language = "en" }) {
  const copy = KIOSK_COPY[language] || KIOSK_COPY.en;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[300px] flex-col items-center justify-center rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-sm"
    >
      <div
        aria-hidden="true"
        className="h-14 w-14 animate-spin rounded-full border-4 border-slate-200 border-t-slate-900"
      />
      <h2 className="mt-6 text-2xl font-bold text-slate-900">{copy.loadingTitle}</h2>
      <p className="mt-2 max-w-md text-base text-slate-600">{copy.loadingSubtitle}</p>
    </div>
  );
}
