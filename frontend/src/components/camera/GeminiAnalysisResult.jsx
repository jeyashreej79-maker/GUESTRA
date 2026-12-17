import { CAMERA_COPY, maskSensitiveValue } from "../../utils/cameraCopy";

/**
 * Displays strict Gemini Vision JSON assessment and marks OCR results as unverified
 * until explicitly confirmed by the guest.
 */
export function GeminiAnalysisResult({ analysis, language = "en" }) {
  const copy = CAMERA_COPY[language] || CAMERA_COPY.en;
  if (!analysis) return null;

  const extractedEntries = Object.entries(analysis.extracted_text || {}).filter(
    ([, val]) => val !== null && val !== undefined && String(val).trim() !== ""
  );

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold text-slate-900">{copy.analysisResultTitle}</h3>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
          {copy.unverifiedBadge}
        </span>
      </div>

      {analysis.fallback_used && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950"
        >
          {copy.fallbackBanner}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs font-semibold uppercase text-slate-500">{copy.imageQualityLabel}</p>
          <p className="mt-1 text-sm font-bold capitalize text-slate-900">
            {analysis.image_quality || "fair"}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs font-semibold uppercase text-slate-500">{copy.faceDetectedLabel}</p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {analysis.face_detected ? copy.yes : copy.no}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs font-semibold uppercase text-slate-500">
            {copy.documentDetectedLabel}
          </p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {analysis.document_detected ? copy.yes : copy.no}
          </p>
        </div>
      </div>

      {extractedEntries.length > 0 && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
            {copy.extractedOcrTitle}
          </p>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            {extractedEntries.map(([key, value]) => (
              <div key={key} className="rounded-lg bg-white p-2.5">
                <dt className="text-xs font-semibold uppercase text-slate-500">{key}</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {key === "id_number" ? maskSensitiveValue(value) : String(value)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {Array.isArray(analysis.missing_fields) && analysis.missing_fields.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
          <span className="font-semibold text-slate-800">{copy.missingFieldsLabel}: </span>
          <span className="text-slate-700">{analysis.missing_fields.join(", ")}</span>
        </div>
      )}

      {Array.isArray(analysis.warnings) && analysis.warnings.length > 0 && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-xs text-sky-950 sm:text-sm">
          <p className="font-bold">{copy.warningsLabel}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {analysis.warnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
