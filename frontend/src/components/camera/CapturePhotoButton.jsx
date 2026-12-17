import { CAMERA_COPY } from "../../utils/cameraCopy";
import { Button } from "../common";

export function CapturePhotoButton({
  language = "en",
  canCapture = false,
  isCapturing = false,
  onCapture,
}) {
  const copy = CAMERA_COPY[language] || CAMERA_COPY.en;

  return (
    <Button
      type="button"
      onClick={onCapture}
      disabled={!canCapture || isCapturing}
      className="min-h-[52px] px-6 text-base font-semibold"
    >
      {isCapturing ? copy.capturingButton : copy.captureButton}
    </Button>
  );
}
