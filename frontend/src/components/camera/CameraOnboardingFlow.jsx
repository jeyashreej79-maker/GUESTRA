import { useCallback, useRef, useState } from "react";
import { recordPhotoConsent } from "../../services/privacyService";
import {
  analyzeVisitorImage,
  confirmImageDetails,
  deleteTemporaryImage,
} from "../../services/visitorService";
import { PROFILE_SOURCES } from "../../types/voiceAssistant";
import { CAMERA_COPY, CAMERA_STATUS } from "../../utils/cameraCopy";
import { Button } from "../common";
import { CameraFallbackPanel } from "./CameraFallbackPanel";
import { CameraPermissionStatus } from "./CameraPermissionStatus";
import { CameraPreview } from "./CameraPreview";
import { CapturePhotoButton } from "./CapturePhotoButton";
import { GeminiAnalysisResult } from "./GeminiAnalysisResult";
import { GuestConfirmationPanel } from "./GuestConfirmationPanel";
import { ImageAnalysisLoading } from "./ImageAnalysisLoading";
import { ManualDetailsForm } from "./ManualDetailsForm";
import { PhotoConsentGate } from "./PhotoConsentGate";
import { VoiceSummaryPanel } from "./VoiceSummaryPanel";

export function CameraOnboardingFlow({
  language = "en",
  initialAnalysis = null,
  initialConsents = null,
  onRegistrationComplete,
  onBack,
  onError,
}) {
  const copy = CAMERA_COPY[language] || CAMERA_COPY.en;
  const previewRef = useRef(null);

  const [cameraStatus, setCameraStatus] = useState(CAMERA_STATUS.STARTING);
  const [phase, setPhase] = useState(initialAnalysis ? "review" : "capture"); // capture | analyzing | review | manual
  const [photoProcessingConsent, setPhotoProcessingConsent] = useState(
    Boolean(initialConsents?.photo_processing_consent)
  );
  const [documentProcessingConsent, setDocumentProcessingConsent] = useState(
    Boolean(initialConsents?.document_processing_consent)
  );
  const [photoStorageConsent, setPhotoStorageConsent] = useState(
    Boolean(initialConsents?.photo_storage_consent)
  );
  const [analysis, setAnalysis] = useState(initialAnalysis);
  const [actionError, setActionError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleStatusChange = useCallback((nextStatus) => {
    setCameraStatus(nextStatus);
  }, []);

  const runImageAnalysis = async (imageBlob, filename = "camera-capture.jpg") => {
    setActionError("");
    if (!photoProcessingConsent) {
      setActionError(copy.consentMissingError);
      return;
    }

    setPhase("analyzing");
    try {
      await recordPhotoConsent({
        photoProcessingConsent: true,
        documentProcessingConsent,
        photoStorageConsent,
        consentTextVersion: `v1.0-camera-${language}`,
      });

      const result = await analyzeVisitorImage({
        imageBlob,
        filename,
        photoProcessingConsent: true,
        documentProcessingConsent,
        photoStorageConsent,
        language,
      });

      setAnalysis(result);
      setPhase("review");
    } catch {
      setActionError(copy.submitErrorFriendly);
      setPhase("manual");
    }
  };

  const handleCaptureClick = async () => {
    setActionError("");
    if (!photoProcessingConsent) {
      setActionError(copy.consentMissingError);
      return;
    }
    try {
      const blob = await previewRef.current?.captureSingleFrame();
      if (!blob) {
        setActionError(copy.submitErrorFriendly);
        return;
      }
      await runImageAnalysis(blob, "kiosk-capture.jpg");
    } catch {
      setActionError(copy.submitErrorFriendly);
      setPhase("manual");
    }
  };

  const handleRetake = async () => {
    if (analysis?.temporary_image_id) {
      try {
        await deleteTemporaryImage(
          analysis.temporary_image_id,
          analysis.temporary_image_token || ""
        );
      } catch {
        // Temporary files also expire automatically via TTL.
      }
    }
    setAnalysis(null);
    setActionError("");
    setPhase("capture");
  };

  const submitConfirmedDetails = async (formValues, usedGeminiSuggestion = true) => {
    setIsSubmitting(true);
    setActionError("");
    try {
      const extracted = analysis?.extracted_text || {};
      const fieldSources = {};
      if (formValues.full_name) {
        fieldSources.full_name =
          usedGeminiSuggestion && extracted.full_name === formValues.full_name
            ? PROFILE_SOURCES.GEMINI_EXTRACTED
            : PROFILE_SOURCES.GUEST_TYPED;
      }
      if (formValues.organization) {
        fieldSources.organization =
          usedGeminiSuggestion &&
          (analysis?.organization === formValues.organization ||
            extracted.organization === formValues.organization)
            ? PROFILE_SOURCES.GEMINI_EXTRACTED
            : PROFILE_SOURCES.GUEST_TYPED;
      }
      if (formValues.host_name) {
        fieldSources.host_name = PROFILE_SOURCES.GUEST_TYPED;
      }
      if (formValues.purpose) {
        fieldSources.purpose =
          usedGeminiSuggestion && analysis?.visit_purpose === formValues.purpose
            ? PROFILE_SOURCES.GEMINI_EXTRACTED
            : PROFILE_SOURCES.GUEST_TYPED;
      }
      if (formValues.phone) {
        fieldSources.phone =
          usedGeminiSuggestion && extracted.phone === formValues.phone
            ? PROFILE_SOURCES.GEMINI_EXTRACTED
            : PROFILE_SOURCES.GUEST_TYPED;
      }
      if (formValues.email) {
        fieldSources.email =
          usedGeminiSuggestion && extracted.email === formValues.email
            ? PROFILE_SOURCES.GEMINI_EXTRACTED
            : PROFILE_SOURCES.GUEST_TYPED;
      }

      const response = await confirmImageDetails({
        full_name: formValues.full_name.trim(),
        organization: (formValues.organization || "").trim(),
        host_name: formValues.host_name.trim(),
        purpose: formValues.purpose.trim(),
        phone: (formValues.phone || "").trim(),
        email: (formValues.email || "").trim().toLowerCase(),
        follow_up_notes: (formValues.follow_up_notes || "").trim(),
        profile_source: usedGeminiSuggestion
          ? PROFILE_SOURCES.GEMINI_EXTRACTED
          : PROFILE_SOURCES.GUEST_TYPED,
        field_sources: fieldSources,
        guest_confirmed: true,
        data_processing_consent: true,
        voice_processing_consent: false,
        photo_processing_consent: photoProcessingConsent,
        document_processing_consent: documentProcessingConsent,
        photo_storage_consent: photoStorageConsent,
        photo_consent: photoStorageConsent,
        temporary_image_id: analysis?.temporary_image_id || null,
        temporary_image_token: analysis?.temporary_image_token || "",
        consent_text_version: `v1.0-camera-${language}`,
      });
      onRegistrationComplete?.(response);
    } catch {
      onError?.();
      setActionError(copy.submitErrorFriendly);
    } finally {
      setIsSubmitting(false);
    }
  };

  const prefilledValues = {
    full_name: analysis?.extracted_text?.full_name || "",
    organization: analysis?.organization || analysis?.extracted_text?.organization || "",
    host_name: "",
    purpose: analysis?.visit_purpose || "",
    phone: analysis?.extracted_text?.phone || "",
    email: analysis?.extracted_text?.email || "",
    follow_up_notes: "",
  };

  return (
    <div className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{copy.sectionTitle}</h2>
          <p className="mt-1 text-sm text-slate-600">{copy.sectionSubtitle}</p>
        </div>
        {onBack && (
          <Button type="button" variant="secondary" onClick={onBack}>
            Back
          </Button>
        )}
      </div>

      {actionError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          {actionError}
        </div>
      )}

      {phase === "capture" && (
        <div className="space-y-5">
          <CameraPermissionStatus status={cameraStatus} language={language} />
          <CameraPreview
            ref={previewRef}
            status={cameraStatus}
            onStatusChange={handleStatusChange}
          />
          <PhotoConsentGate
            language={language}
            photoProcessingConsent={photoProcessingConsent}
            documentProcessingConsent={documentProcessingConsent}
            photoStorageConsent={photoStorageConsent}
            onChangePhotoProcessing={(val) => {
              setActionError("");
              setPhotoProcessingConsent(val);
            }}
            onChangeDocumentProcessing={setDocumentProcessingConsent}
            onChangePhotoStorage={setPhotoStorageConsent}
          />

          {(cameraStatus === CAMERA_STATUS.DENIED ||
            cameraStatus === CAMERA_STATUS.UNAVAILABLE) && (
            <CameraFallbackPanel
              language={language}
              photoProcessingConsent={photoProcessingConsent}
              onUploadFile={(file) => runImageAnalysis(file, file.name || "uploaded-photo.jpg")}
              onContinueManual={() => setPhase("manual")}
            />
          )}

          <div className="flex flex-wrap items-center gap-3">
            <CapturePhotoButton
              language={language}
              canCapture={cameraStatus === CAMERA_STATUS.ACTIVE && photoProcessingConsent}
              onCapture={handleCaptureClick}
            />
            <Button
              type="button"
              variant="secondary"
              onClick={() => setPhase("manual")}
              className="min-h-[52px]"
            >
              {copy.switchManualBtn}
            </Button>
          </div>
        </div>
      )}

      {phase === "analyzing" && <ImageAnalysisLoading language={language} />}

      {phase === "review" && analysis && (
        <div className="space-y-5">
          <GeminiAnalysisResult analysis={analysis} language={language} />
          <VoiceSummaryPanel
            analysis={analysis}
            language={language}
            onFallbackToManual={() => setPhase("manual")}
          />
          <GuestConfirmationPanel
            language={language}
            initialValues={prefilledValues}
            isSubmitting={isSubmitting}
            hasTemporaryImage={Boolean(analysis.temporary_image_id)}
            onConfirmSubmit={(vals) => submitConfirmedDetails(vals, true)}
            onRetake={handleRetake}
            onSwitchManual={() => setPhase("manual")}
          />
        </div>
      )}

      {phase === "manual" && (
        <ManualDetailsForm
          language={language}
          initialValues={prefilledValues}
          isSubmitting={isSubmitting}
          onSubmitManual={(vals) => submitConfirmedDetails(vals, false)}
          onBack={() => setPhase("capture")}
        />
      )}
    </div>
  );
}
