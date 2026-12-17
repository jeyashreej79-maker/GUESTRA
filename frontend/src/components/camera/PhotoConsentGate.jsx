import { CAMERA_COPY } from "../../utils/cameraCopy";

/**
 * Displays privacy notice and separate unchecked-by-default camera/OCR/storage consents.
 */
export function PhotoConsentGate({
  language = "en",
  photoProcessingConsent = false,
  documentProcessingConsent = false,
  photoStorageConsent = false,
  onChangePhotoProcessing,
  onChangeDocumentProcessing,
  onChangePhotoStorage,
}) {
  const copy = CAMERA_COPY[language] || CAMERA_COPY.en;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sky-950">
        <p className="text-xs font-bold uppercase tracking-wider text-sky-800">
          {copy.privacyTitle}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-sky-900 sm:text-sm">
          {copy.privacyBody}
        </p>
      </div>

      <div className="space-y-3">
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-sm text-slate-900">
          <input
            type="checkbox"
            checked={Boolean(photoProcessingConsent)}
            onChange={(e) => onChangePhotoProcessing?.(e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-slate-300"
          />
          <span>
            <span className="block text-xs font-bold uppercase tracking-wider text-rose-700">
              {copy.consentRequiredTag}
            </span>
            <span>{copy.photoConsentLabel}</span>
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-800">
          <input
            type="checkbox"
            checked={Boolean(documentProcessingConsent)}
            onChange={(e) => onChangeDocumentProcessing?.(e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-slate-300"
          />
          <span>
            <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
              {copy.consentOptionalTag}
            </span>
            <span>{copy.documentConsentLabel}</span>
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-800">
          <input
            type="checkbox"
            checked={Boolean(photoStorageConsent)}
            onChange={(e) => onChangePhotoStorage?.(e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-slate-300"
          />
          <span>
            <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
              {copy.consentOptionalTag}
            </span>
            <span>{copy.storageConsentLabel}</span>
          </span>
        </label>
      </div>
    </div>
  );
}
