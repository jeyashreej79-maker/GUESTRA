import { CAMERA_COPY } from "../../utils/cameraCopy";

export function ImageAnalysisLoading({ language = "en" }) {
  const copy = CAMERA_COPY[language] || CAMERA_COPY.en;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center space-y-4 rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-sm"
    >
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-slate-200 border-t-slate-900" />
      <h3 className="text-xl font-bold text-slate-900">{copy.analyzingTitle}</h3>
      <p className="max-w-md text-sm text-slate-600">{copy.analyzingSubtitle}</p>
    </div>
  );
}
