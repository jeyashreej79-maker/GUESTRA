import { useEffect, useRef, useState } from "react";
import { Button } from "../common";

/**
 * Consented camera capture component with manual file-upload fallback if camera permission fails.
 * Never performs facial recognition or stores photos permanently on local kiosk/Pi storage.
 */
export function CameraCapture({
  isUploading = false,
  onUploadPhoto,
  onClose,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [cameraError, setCameraError] = useState("");
  const [cameraReady, setCameraReady] = useState(false);
  const [capturedBlob, setCapturedBlob] = useState(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState("");
  const [manualFile, setManualFile] = useState(null);

  useEffect(() => {
    let active = true;

    async function startCamera() {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        if (active) {
          setCameraError(
            "Browser camera access is unavailable. Please upload a consented photo manually or skip."
          );
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setCameraReady(true);
      } catch {
        if (active) {
          setCameraError(
            "Camera permission was denied or no camera was detected. Use the manual photo upload fallback below or skip."
          );
        }
      }
    }

    startCamera();

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (capturedPreviewUrl && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(capturedPreviewUrl);
      }
    };
  }, [capturedPreviewUrl]);

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        setCapturedBlob(blob);
        setManualFile(null);
        if (typeof URL.createObjectURL === "function") {
          setCapturedPreviewUrl(URL.createObjectURL(blob));
        }
      },
      "image/jpeg",
      0.9
    );
  };

  const handleManualFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    setManualFile(file);
    setCapturedBlob(null);
    if (file && typeof URL.createObjectURL === "function") {
      setCapturedPreviewUrl(URL.createObjectURL(file));
    }
  };

  const handleConfirmUpload = async () => {
    const target = manualFile || capturedBlob;
    if (!target) return;
    const name = manualFile?.name || "consented-capture.jpg";
    await onUploadPhoto(target, name);
  };

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      {cameraError ? (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
          {cameraError}
        </div>
      ) : !capturedPreviewUrl ? (
        <div className="space-y-3">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="max-h-64 w-full rounded-xl bg-slate-900 object-cover"
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={handleCaptureFrame} disabled={!cameraReady}>
              Capture Photo
            </Button>
            {onClose && (
              <Button type="button" variant="secondary" onClick={onClose}>
                Cancel Camera
              </Button>
            )}
          </div>
        </div>
      ) : null}

      {capturedPreviewUrl && (
        <div className="space-y-3">
          <img
            src={capturedPreviewUrl}
            alt="Consented visitor capture preview"
            className="max-h-56 rounded-xl border border-slate-200 object-cover"
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={handleConfirmUpload} disabled={isUploading}>
              {isUploading ? "Uploading..." : "Save Consented Photo"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setCapturedBlob(null);
                setManualFile(null);
                setCapturedPreviewUrl("");
              }}
              disabled={isUploading}
            >
              Retake / Clear
            </Button>
          </div>
        </div>
      )}

      <div className="border-t border-slate-100 pt-3">
        <label htmlFor="manual-photo-upload" className="mb-1 block text-xs font-semibold text-slate-700">
          Manual Photo Upload Fallback (.jpg, .png, .webp)
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="manual-photo-upload"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleManualFileChange}
            className="text-xs text-slate-700"
          />
          {onClose && (
            <Button type="button" variant="secondary" onClick={onClose} className="px-3 py-1 text-xs">
              Skip Photo Capture
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
