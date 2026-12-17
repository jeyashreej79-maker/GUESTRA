import { useState } from "react";
import { CAMERA_STATUS } from "../../utils/cameraCopy";
import { KIOSK_COPY } from "../../utils/kioskCopy";
import { CameraPermissionStatus, CameraPreview } from "../camera";
import { Button } from "../common";

export function WelcomeScreen({ language = "en", onStart, onStartCamera }) {
  const copy = KIOSK_COPY[language] || KIOSK_COPY.en;
  const [cameraStatus, setCameraStatus] = useState(CAMERA_STATUS.STARTING);

  return (
    <div className="space-y-6 rounded-3xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">
      <div className="space-y-3">
        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-slate-700">
          {copy.labBadge}
        </span>
        <h2 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          {copy.welcomeTitle}
        </h2>
        <p className="max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
          {copy.welcomeSubtitle}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <CameraPreview status={cameraStatus} onStatusChange={setCameraStatus} />
          <CameraPermissionStatus status={cameraStatus} language={language} />
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-sky-200 bg-sky-50 p-5 text-sky-950">
          <div>
            <p className="text-sm font-bold">{copy.privacyTitle}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-sky-900">{copy.privacyNotice}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button
              type="button"
              onClick={onStart}
              className="min-h-[56px] w-full rounded-2xl px-8 py-4 text-base font-semibold sm:w-auto"
            >
              {copy.startCheckIn}
            </Button>
            {onStartCamera && (
              <Button
                type="button"
                variant="secondary"
                onClick={onStartCamera}
                className="min-h-[56px] w-full rounded-2xl px-6 py-4 text-base font-semibold sm:w-auto"
              >
                {copy.startCameraCheckIn}
              </Button>
            )}
            <span className="text-sm font-semibold text-emerald-800">
              {copy.underTwoMinutes}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
