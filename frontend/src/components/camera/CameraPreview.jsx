import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { CAMERA_STATUS } from "../../utils/cameraCopy";

/**
 * Automatically starts read-only local webcam preview when mounted.
 * Never captures, uploads, or stores frames automatically.
 */
export const CameraPreview = forwardRef(function CameraPreview(
  { status, onStatusChange, retryNonce = 0, large = false },
  ref
) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  useImperativeHandle(ref, () => ({
    getVideoElement() {
      return videoRef.current;
    },
    captureSingleFrame() {
      return new Promise((resolve, reject) => {
        const video = videoRef.current;
        if (!video) {
          reject(new Error("Camera preview is not ready."));
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 480;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas context unavailable."));
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("Unable to capture image frame."));
              return;
            }
            resolve(blob);
          },
          "image/jpeg",
          0.9
        );
      });
    },
  }));

  useEffect(() => {
    let active = true;
    const trackEndedHandlers = [];

    async function startPreview() {
      onStatusChange?.(CAMERA_STATUS.STARTING);
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        if (active) {
          onStatusChange?.(CAMERA_STATUS.UNAVAILABLE);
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
        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          let playImplemented = true;
          try {
            const playResult = videoEl.play?.();
            if (playResult && typeof playResult.catch === "function") {
              playResult.catch(() => {});
            }
          } catch {
            // jsdom throws synchronously on HTMLMediaElement.play().
            playImplemented = false;
          }

          if (playImplemented && videoEl.readyState < 2) {
            await new Promise((resolve) => {
              const done = () => {
                videoEl.removeEventListener?.("loadeddata", done);
                videoEl.removeEventListener?.("canplay", done);
                resolve();
              };
              videoEl.addEventListener?.("loadeddata", done);
              videoEl.addEventListener?.("canplay", done);
              setTimeout(done, 400);
            });
          }
        }
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.getTracks().forEach((track) => {
          const onEnded = () => {
            if (active) {
              onStatusChange?.(CAMERA_STATUS.DISCONNECTED);
            }
          };
          if (typeof track.addEventListener === "function") {
            track.addEventListener("ended", onEnded);
            trackEndedHandlers.push([track, onEnded]);
          }
        });
        onStatusChange?.(CAMERA_STATUS.ACTIVE);
      } catch (err) {
        if (!active) return;
        const name = String(err?.name || "").toLowerCase();
        if (name.includes("notallowed") || name.includes("permission")) {
          onStatusChange?.(CAMERA_STATUS.DENIED);
        } else {
          onStatusChange?.(CAMERA_STATUS.UNAVAILABLE);
        }
      }
    }

    startPreview();

    return () => {
      active = false;
      trackEndedHandlers.forEach(([track, handler]) => {
        track.removeEventListener?.("ended", handler);
      });
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [onStatusChange, retryNonce]);

  const frameHeightClass = large
    ? "h-[340px] sm:h-[440px] lg:h-[480px]"
    : "max-h-72";

  return (
    <div className="overflow-hidden rounded-2xl border-2 border-slate-900 bg-slate-900 shadow-md">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-label="Guest kiosk camera preview"
        className={`w-full object-cover ${frameHeightClass} ${
          status === CAMERA_STATUS.ACTIVE ? "block" : "hidden"
        }`}
      />
      {status !== CAMERA_STATUS.ACTIVE && (
        <div
          className={`flex flex-col items-center justify-center gap-2 px-6 text-center text-sm text-slate-200 ${
            large ? "h-[340px] sm:h-[440px] lg:h-[480px]" : "h-48"
          }`}
        >
          <p className="font-semibold text-white">
            {status === CAMERA_STATUS.STARTING
              ? "Requesting browser camera permission..."
              : status === CAMERA_STATUS.DENIED
              ? "Camera permission was denied."
              : status === CAMERA_STATUS.DISCONNECTED
              ? "Camera disconnected."
              : "Live camera preview is unavailable."}
          </p>
          <p className="max-w-md text-xs text-slate-300">
            {status === CAMERA_STATUS.STARTING
              ? "Allow camera access in your browser prompt to start the live reception preview."
              : status === CAMERA_STATUS.DENIED
              ? "Please allow camera access in your browser site settings and click Retry Camera, or use Visitor Registration in the top bar."
              : "Check your webcam connection and click Retry Camera, or use Visitor Registration in the top bar."}
          </p>
        </div>
      )}
    </div>
  );
});
