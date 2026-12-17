import { useState } from "react";
import { Button } from "../common";

/**
 * Enforces explicit photo_consent before allowing the camera to be opened.
 * Camera remains completely disabled and unmounted when photoConsent is false.
 */
export function PhotoConsentGuard({
  photoConsent = false,
  canCapture = true,
  children,
}) {
  const [cameraOpened, setCameraOpened] = useState(false);

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Photo Consent Status
          </p>
          <p
            className={`mt-0.5 text-sm font-semibold ${
              photoConsent ? "text-emerald-800" : "text-rose-800"
            }`}
          >
            {photoConsent
              ? "Explicit Photo Consent Granted"
              : "Camera Disabled — Photo Consent Not Granted"}
          </p>
        </div>

        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            photoConsent
              ? "bg-emerald-100 text-emerald-900"
              : "bg-rose-100 text-rose-900"
          }`}
        >
          {photoConsent ? "CONSENTED" : "DISABLED"}
        </span>
      </div>

      {!photoConsent ? (
        <p className="text-xs text-slate-700">
          Photo capture is strictly disabled because this visitor has not granted photo consent. No camera stream will be opened.
        </p>
      ) : !canCapture ? (
        <p className="text-xs text-slate-600">
          Your role does not have permission to capture visitor photos.
        </p>
      ) : !cameraOpened ? (
        <div className="space-y-2">
          <p className="text-xs text-slate-600">
            No facial recognition or automatic identification is used. Photos are uploaded directly to protected backend storage.
          </p>
          <Button type="button" onClick={() => setCameraOpened(true)}>
            Open Camera for Consented Capture
          </Button>
        </div>
      ) : (
        children({ onCloseCamera: () => setCameraOpened(false) })
      )}
    </div>
  );
}
