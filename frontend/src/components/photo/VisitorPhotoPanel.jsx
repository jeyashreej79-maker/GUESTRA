import { useCallback, useEffect, useState } from "react";
import {
  deleteVisitorPhoto,
  fetchVisitorPhotoBlob,
  getVisitorPhotoMeta,
  uploadVisitorPhoto,
} from "../../services/photoService";
import { Button } from "../common";
import { CameraCapture } from "./CameraCapture";
import { PhotoConsentGuard } from "./PhotoConsentGuard";

export function VisitorPhotoPanel({
  visitorId,
  photoConsent = false,
  canManagePhoto = false,
  onPhotoUpdated,
}) {
  const [meta, setMeta] = useState(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  const loadPhotoState = useCallback(async () => {
    if (!visitorId || !canManagePhoto) return;
    setErrorMessage("");
    try {
      const info = await getVisitorPhotoMeta(visitorId);
      setMeta(info);
      if (info?.retention?.has_photo && info?.photo_consent) {
        const blob = await fetchVisitorPhotoBlob(visitorId);
        if (typeof URL.createObjectURL === "function") {
          setPhotoUrl(URL.createObjectURL(blob));
        }
      } else {
        setPhotoUrl("");
      }
    } catch {
      setPhotoUrl("");
    }
  }, [visitorId, canManagePhoto]);

  useEffect(() => {
    loadPhotoState();
  }, [loadPhotoState]);

  useEffect(() => {
    return () => {
      if (photoUrl && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(photoUrl);
      }
    };
  }, [photoUrl]);

  const handleUpload = async (fileOrBlob, filename) => {
    setIsBusy(true);
    setErrorMessage("");
    setStatusMessage("");
    try {
      const res = await uploadVisitorPhoto(visitorId, fileOrBlob, filename);
      setStatusMessage("Consented visitor photo saved to protected storage.");
      await loadPhotoState();
      onPhotoUpdated?.(res.visitor);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Could not upload visitor photo.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleDelete = async () => {
    setIsBusy(true);
    setErrorMessage("");
    setStatusMessage("");
    try {
      await deleteVisitorPhoto(visitorId);
      setPhotoUrl("");
      setStatusMessage("Visitor photo deleted from protected storage.");
      await loadPhotoState();
      onPhotoUpdated?.();
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Could not delete visitor photo.");
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="space-y-3 border-t border-slate-100 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
          Consent-Based Visitor Photo
        </h4>
        {meta?.retention?.retention_days && (
          <span className="text-xs text-slate-500">
            Retention: {meta.retention.retention_days} days
          </span>
        )}
      </div>

      {errorMessage && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {errorMessage}
        </div>
      )}

      {statusMessage && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
          {statusMessage}
        </div>
      )}

      {photoUrl && (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white p-3">
          <img
            src={photoUrl}
            alt="Stored consented visitor"
            className="h-24 w-24 rounded-xl object-cover"
          />
          <div className="space-y-2 text-xs">
            <p className="font-semibold text-slate-900">Stored Protected Photo</p>
            {meta?.retention?.expires_at && (
              <p className="text-slate-600">
                Auto-expires: {new Date(meta.retention.expires_at).toLocaleDateString()}
              </p>
            )}
            {canManagePhoto && (
              <Button
                type="button"
                variant="secondary"
                onClick={handleDelete}
                disabled={isBusy}
                className="border-rose-300 px-3 py-1 text-xs text-rose-700 hover:bg-rose-50"
              >
                Delete Photo
              </Button>
            )}
          </div>
        </div>
      )}

      <PhotoConsentGuard photoConsent={photoConsent} canCapture={canManagePhoto}>
        {({ onCloseCamera }) => (
          <CameraCapture
            isUploading={isBusy}
            onUploadPhoto={async (blob, filename) => {
              await handleUpload(blob, filename);
              onCloseCamera();
            }}
            onClose={onCloseCamera}
          />
        )}
      </PhotoConsentGuard>
    </div>
  );
}
