import { useState } from "react";
import { CAMERA_COPY } from "../../utils/cameraCopy";
import { Button } from "../common";

export function CameraFallbackPanel({
  language = "en",
  photoProcessingConsent = false,
  onUploadFile,
  onContinueManual,
}) {
  const copy = CAMERA_COPY[language] || CAMERA_COPY.en;
  const [selectedFile, setSelectedFile] = useState(null);
  const [error, setError] = useState("");

  const handleAnalyzeUpload = () => {
    setError("");
    if (!photoProcessingConsent) {
      setError(copy.consentMissingError);
      return;
    }
    if (!selectedFile) {
      setError("Select a JPEG, PNG, or WEBP image first.");
      return;
    }
    onUploadFile?.(selectedFile);
  };

  return (
    <div className="space-y-4 rounded-2xl border border-amber-200 bg-amber-50 p-5">
      <h3 className="text-base font-bold text-amber-950">{copy.fallbackTitle}</h3>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      <label className="block text-sm font-medium text-amber-950">
        {copy.fallbackUploadLabel}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            setError("");
            setSelectedFile(e.target.files?.[0] || null);
          }}
          className="mt-2 block w-full text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white"
        />
      </label>

      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          onClick={handleAnalyzeUpload}
          disabled={!selectedFile || !photoProcessingConsent}
          className="min-h-[44px]"
        >
          {copy.analyzeUploadedBtn}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={onContinueManual}
          className="min-h-[44px]"
        >
          {copy.continueManualBtn}
        </Button>
      </div>
    </div>
  );
}
