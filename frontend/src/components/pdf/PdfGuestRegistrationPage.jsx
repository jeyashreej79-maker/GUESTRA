import { useEffect, useMemo, useRef, useState } from "react";
import {
  extractPdfGuestProfile,
  generateWelcomeAudio,
  generateWelcomeSpeech,
  registerVisitor,
} from "../../services/visitorService";
import { LANGUAGES, PROFILE_SOURCES } from "../../types/voiceAssistant";
import { Button, Card } from "../common";
import { CameraCapture } from "../photo";
import { SynchronizedWelcomePlayer } from "./SynchronizedWelcomePlayer";

const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB

export const PDF_EXTRACTED_FIELD_DEFS = [
  { key: "full_name", label: "Full Name", type: "text", required: true },
  { key: "email", label: "Email Address", type: "email", required: false },
  { key: "linkedin_profile", label: "LinkedIn Profile", type: "url", required: false },
  { key: "github_profile", label: "GitHub Profile", type: "url", required: false },
  { key: "job_role", label: "Job Role", type: "text", required: false },
  { key: "current_designation", label: "Current Designation", type: "text", required: false },
  { key: "organization", label: "Company / Organization", type: "text", required: false },
  { key: "current_professional_position", label: "Current Professional Position", type: "text", required: false },
  { key: "professional_experience", label: "Professional Experience", type: "textarea", required: false },
  { key: "major_achievements", label: "Major Achievements", type: "textarea", required: false },
  { key: "skills_specializations", label: "Skills and Specializations", type: "textarea", required: false },
  { key: "projects_contributions", label: "Projects and Contributions", type: "textarea", required: false },
  { key: "educational_qualification", label: "Educational Qualification", type: "textarea", required: false },
  { key: "awards_certifications", label: "Awards and Certifications", type: "textarea", required: false },
];

const INITIAL_PDF_PROFILE = PDF_EXTRACTED_FIELD_DEFS.reduce(
  (acc, item) => ({ ...acc, [item.key]: "" }),
  { phone: "" }
);

function formatBytes(bytes) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * PDF-Driven Guest Registration & Welcome Audio Preparation.
 * Order:
 * 1. PDF Upload -> 2. Processing Status -> 3. Extracted Details ->
 * 4. Admin Review / Approve -> 5. Guest Photo -> 6. Voice Assistant ->
 * 7. Speech Preview / Edit -> 8. Save
 */
export function PdfGuestRegistrationPage({ onSavedSuccess }) {
  const fileInputRef = useRef(null);
  const photoFileInputRef = useRef(null);

  // 1 & 2. PDF Upload & Async Processing Status
  const [selectedPdfFile, setSelectedPdfFile] = useState(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const [processingStage, setProcessingStage] = useState("idle"); // idle | validating | extracting | ready | error
  const [jobProgressPct, setJobProgressPct] = useState(0);
  const [jobStageLabel, setJobStageLabel] = useState("Waiting for PDF upload");
  const [extractionMeta, setExtractionMeta] = useState(null);

  // 3 & 4. Extracted Details, Appointment & Admin Review/Approve
  const [profileFields, setProfileFields] = useState({ ...INITIAL_PDF_PROFILE });
  const [fieldSources, setFieldSources] = useState({});
  const [missingFields, setMissingFields] = useState(
    PDF_EXTRACTED_FIELD_DEFS.map((f) => f.key)
  );
  const [hostName, setHostName] = useState("iGRID Laboratory Reception");
  const [visitPurpose, setVisitPurpose] = useState("Laboratory Technical Visit & Collaboration");
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scheduledTime, setScheduledTime] = useState("10:00");
  const [greetingPeriod, setGreetingPeriod] = useState("Morning");
  const [aiExtractionApproved, setAiExtractionApproved] = useState(false);

  // 5. Guest Photo (upload or camera capture)
  const [photoConsent, setPhotoConsent] = useState(false);
  const [photoBlob, setPhotoBlob] = useState(null);
  const [photoFilename, setPhotoFilename] = useState("");
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
  const [showCameraCapture, setShowCameraCapture] = useState(false);

  // 6 & 7. Voice Assistant & Speech Preview/Edit + Server Audio Cache
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceLanguage, setVoiceLanguage] = useState(LANGUAGES.EN);
  const [voiceRate, setVoiceRate] = useState(0.96);
  const [voiceURI, setVoiceURI] = useState("");
  const [autoPlayOnArrival, setAutoPlayOnArrival] = useState(true);
  const [welcomeSpeech, setWelcomeSpeech] = useState("");
  const [isGeneratingSpeech, setIsGeneratingSpeech] = useState(false);
  const [speechError, setSpeechError] = useState("");
  const [speechFallbackUsed, setSpeechFallbackUsed] = useState(false);
  const [serverAudioInfo, setServerAudioInfo] = useState(null);

  // 8. Consents & Save
  const [dataProcessingConsent, setDataProcessingConsent] = useState(false);
  const [voiceProcessingConsent, setVoiceProcessingConsent] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedResult, setSavedResult] = useState(null);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(pdfPreviewUrl);
      }
    };
  }, [pdfPreviewUrl]);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(photoPreviewUrl);
      }
    };
  }, [photoPreviewUrl]);

  const validateClientPdf = (file) => {
    if (!file) return "Please select a PDF file.";
    const isPdfMime = !file.type || file.type === "application/pdf";
    const isPdfExt = (file.name || "").toLowerCase().endsWith(".pdf");
    if (!isPdfExt || !isPdfMime) {
      return "Invalid file type. Only .pdf documents are supported.";
    }
    if (file.size <= 0) {
      return "Uploaded PDF file is empty.";
    }
    if (file.size > MAX_PDF_BYTES) {
      return "PDF size exceeds the 20 MB limit.";
    }
    return "";
  };

  const handleProcessPdfFile = async (file) => {
    const validationMsg = validateClientPdf(file);
    if (validationMsg) {
      setPdfError(validationMsg);
      setProcessingStage("error");
      setJobProgressPct(0);
      setJobStageLabel(validationMsg);
      return;
    }

    setPdfError("");
    setSpeechError("");
    setSaveError("");
    setSavedResult(null);
    setAiExtractionApproved(false);
    setWelcomeSpeech("");
    setServerAudioInfo(null);

    if (pdfPreviewUrl && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(pdfPreviewUrl);
    }
    const nextPreview =
      typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : "";
    setSelectedPdfFile(file);
    setPdfPreviewUrl(nextPreview);

    setProcessingStage("validating");
    setJobProgressPct(15);
    setJobStageLabel("Validating PDF & uploading...");

    try {
      setProcessingStage("extracting");
      const res = await extractPdfGuestProfile({
        pdfFile: file,
        language: voiceLanguage,
        onProgress: ({ progress_pct, stage_label }) => {
          if (typeof progress_pct === "number") setJobProgressPct(progress_pct);
          if (stage_label) setJobStageLabel(stage_label);
        },
      });

      const extracted = res.extracted_fields || {};
      const nextProfile = { ...INITIAL_PDF_PROFILE };
      for (const def of PDF_EXTRACTED_FIELD_DEFS) {
        nextProfile[def.key] = extracted[def.key] || "";
      }
      nextProfile.phone = extracted.phone || "";

      if (extracted.host_name) setHostName(extracted.host_name);
      if (extracted.visit_purpose) setVisitPurpose(extracted.visit_purpose);

      setProfileFields(nextProfile);
      setFieldSources(res.field_sources || {});
      setMissingFields(res.missing_fields || []);
      setExtractionMeta(res);
      setJobProgressPct(100);
      setJobStageLabel("Extraction complete — ready for admin review");
      setProcessingStage("ready");
    } catch (err) {
      setProcessingStage("error");
      setJobProgressPct(0);
      const errMsg =
        err?.response?.data?.detail ||
        err?.message ||
        "Could not process the uploaded PDF. Please verify the PDF or try another file.";
      setJobStageLabel(errMsg);
      setPdfError(errMsg);
    }
  };

  const handleRemovePdf = () => {
    if (pdfPreviewUrl && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(pdfPreviewUrl);
    }
    setSelectedPdfFile(null);
    setPdfPreviewUrl("");
    setExtractionMeta(null);
    setProcessingStage("idle");
    setJobProgressPct(0);
    setJobStageLabel("Waiting for PDF upload");
    setPdfError("");
    setProfileFields({ ...INITIAL_PDF_PROFILE });
    setFieldSources({});
    setMissingFields(PDF_EXTRACTED_FIELD_DEFS.map((f) => f.key));
    setAiExtractionApproved(false);
    setWelcomeSpeech("");
    setServerAudioInfo(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleFieldChange = (key, value) => {
    setProfileFields((prev) => ({ ...prev, [key]: value }));
    setFieldSources((prev) => ({
      ...prev,
      [key]: value.trim() ? PROFILE_SOURCES.STAFF_ENTERED : undefined,
    }));
    setMissingFields((prev) => {
      const cleaned = prev.filter((item) => item !== key);
      if (!value.trim() && PDF_EXTRACTED_FIELD_DEFS.some((d) => d.key === key)) {
        return [...cleaned, key];
      }
      return cleaned;
    });
    if (aiExtractionApproved) {
      setAiExtractionApproved(false);
    }
  };

  const handleApproveAndGenerateSpeech = async (targetLang = voiceLanguage) => {
    if (!aiExtractionApproved) {
      setSpeechError("Admin approval of extracted guest details is required first.");
      return;
    }
    if (!profileFields.full_name?.trim()) {
      setSpeechError("Full Name is required before generating the welcome speech.");
      return;
    }
    setSpeechError("");
    setIsGeneratingSpeech(true);
    try {
      const approvedPayload = {};
      for (const def of PDF_EXTRACTED_FIELD_DEFS) {
        if (profileFields[def.key]?.trim()) {
          approvedPayload[def.key] = profileFields[def.key].trim();
        }
      }
      const res = await generateWelcomeSpeech({
        approvedProfile: approvedPayload,
        approvedByAdmin: true,
        language: targetLang,
        greetingPeriod,
      });
      const generatedText = res.welcome_speech || "";
      setWelcomeSpeech(generatedText);
      setSpeechFallbackUsed(Boolean(res.fallback_used));

      if (generatedText && voiceEnabled) {
        try {
          const audioRes = await generateWelcomeAudio({
            text: generatedText,
            language: targetLang,
            voice: voiceURI,
            approvedByAdmin: true,
          });
          setServerAudioInfo(audioRes);
        } catch {
          setServerAudioInfo(null);
        }
      }
    } catch (err) {
      setSpeechError(
        err?.response?.data?.detail || "Could not generate personalized welcome speech."
      );
    } finally {
      setIsGeneratingSpeech(false);
    }
  };

  const handleAttachPhoto = (blobOrFile, name = "guest-photo.jpg") => {
    if (!photoConsent) return;
    if (photoPreviewUrl && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    setPhotoBlob(blobOrFile);
    setPhotoFilename(name);
    setPhotoPreviewUrl(
      typeof URL.createObjectURL === "function" ? URL.createObjectURL(blobOrFile) : ""
    );
    setShowCameraCapture(false);
  };

  const handleTogglePhotoConsent = (checked) => {
    setPhotoConsent(checked);
    if (!checked) {
      if (photoPreviewUrl && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(photoPreviewUrl);
      }
      setPhotoBlob(null);
      setPhotoFilename("");
      setPhotoPreviewUrl("");
      setShowCameraCapture(false);
    }
  };

  const extractedCount = useMemo(
    () =>
      PDF_EXTRACTED_FIELD_DEFS.filter((d) => Boolean(profileFields[d.key]?.trim())).length,
    [profileFields]
  );

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaveError("");

    if (!profileFields.full_name?.trim()) {
      setSaveError("Full Name is required (upload a PDF or complete the extracted profile).");
      return;
    }
    if (!profileFields.email?.trim() && !profileFields.phone?.trim()) {
      setSaveError("At least an Email Address or Phone Number is required to save the guest profile.");
      return;
    }
    if (!hostName.trim() || !visitPurpose.trim()) {
      setSaveError("Host Name and Visit Purpose are required in Section 4 (Admin Review & Approve).");
      return;
    }
    if (!aiExtractionApproved) {
      setSaveError("Please approve the extracted guest details in Section 4 before saving.");
      return;
    }
    if (!dataProcessingConsent) {
      setSaveError("Explicit Data Processing Consent is required in Section 8.");
      return;
    }
    if (welcomeSpeech.trim() && voiceEnabled && !voiceProcessingConsent) {
      setSaveError("Please enable Voice Consent in Section 8 to save the AI welcome speech.");
      return;
    }

    setIsSaving(true);
    try {
      const displaySnapshot = {};
      for (const def of PDF_EXTRACTED_FIELD_DEFS) {
        displaySnapshot[def.key] = profileFields[def.key]?.trim() || "Not Available";
      }

      const audioPrefs = {
        enabled: Boolean(voiceEnabled),
        language: voiceLanguage,
        rate: voiceRate,
        voice: serverAudioInfo?.voice || voiceURI,
        voice_uri: serverAudioInfo?.voice || voiceURI,
        audio_hash: serverAudioInfo?.audio_hash || "",
        auto_play_on_arrival: Boolean(autoPlayOnArrival && voiceEnabled),
      };

      const cleanedSources = {};
      for (const [k, v] of Object.entries(fieldSources)) {
        if (v) cleanedSources[k] = v;
      }
      cleanedSources.purpose = cleanedSources.purpose || PROFILE_SOURCES.STAFF_ENTERED;
      cleanedSources.host_name = cleanedSources.host_name || PROFILE_SOURCES.STAFF_ENTERED;

      const formData = new FormData();
      formData.append("full_name", profileFields.full_name.trim());
      formData.append("email", (profileFields.email || "").trim().toLowerCase());
      formData.append("phone", (profileFields.phone || "").trim());
      formData.append("organization", (profileFields.organization || "").trim());
      formData.append("host_name", hostName.trim());
      formData.append("purpose", visitPurpose.trim());
      formData.append("scheduled_date", scheduledDate || "");
      if (scheduledTime) {
        formData.append("scheduled_time", scheduledTime);
      }

      for (const def of PDF_EXTRACTED_FIELD_DEFS) {
        if (!["full_name", "email", "organization"].includes(def.key)) {
          formData.append(def.key, (profileFields[def.key] || "").trim());
        }
      }

      formData.append(
        "profile_source",
        extractionMeta ? PROFILE_SOURCES.GEMINI_EXTRACTED : PROFILE_SOURCES.STAFF_ENTERED
      );
      formData.append("field_sources", JSON.stringify(cleanedSources));
      formData.append("extracted_profile_data", JSON.stringify(displaySnapshot));
      formData.append("ai_extraction_approved", "true");
      formData.append("welcome_speech_text", welcomeSpeech.trim());
      formData.append("welcome_speech_approved", String(Boolean(welcomeSpeech.trim())));
      formData.append("audio_preferences", JSON.stringify(audioPrefs));

      if (extractionMeta?.temporary_pdf_id) {
        formData.append("temporary_pdf_id", extractionMeta.temporary_pdf_id);
        formData.append("temporary_pdf_token", extractionMeta.temporary_pdf_token || "");
        formData.append("pdf_document_name", extractionMeta.pdf_filename || selectedPdfFile?.name || "");
        formData.append("pdf_page_count", String(extractionMeta.page_count || 1));
      } else if (selectedPdfFile) {
        formData.append("pdf_document", selectedPdfFile, selectedPdfFile.name);
      }

      formData.append("data_processing_consent", "true");
      formData.append("voice_processing_consent", String(Boolean(voiceProcessingConsent)));
      formData.append("voice_data_processed", "false");
      formData.append("photo_consent", String(Boolean(photoConsent)));
      if (photoConsent && photoBlob) {
        formData.append("photo", photoBlob, photoFilename || "guest-photo.jpg");
      }

      const saved = await registerVisitor(formData);
      setSavedResult(saved);
      onSavedSuccess?.(saved);
    } catch (err) {
      const apiErr = err?.response?.data;
      const msg =
        apiErr?.detail ||
        apiErr?.contact?.[0] ||
        apiErr?.data_processing_consent?.[0] ||
        "Could not save guest profile. Please check required fields.";
      setSaveError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSaveProfile} noValidate className="space-y-6">
      {/* Navy-Blue & White Header Banner */}
      <div className="rounded-3xl bg-slate-900 p-6 text-white shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <span className="inline-flex items-center rounded-full bg-blue-500/20 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-blue-100">
              iGRID Laboratory • PDF-Driven Guest Registration
            </span>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              AI PDF-Based Guest Profile Extraction &amp; Voice Welcome
            </h1>
            <p className="max-w-3xl text-sm text-slate-200">
              Upload a guest PDF resume or profile. Gemini &amp; OCR extract all 14 details asynchronously, prefill the review form, and prepare cached bilingual welcome audio.
            </p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-right text-xs">
            <p className="font-semibold text-blue-100">Extracted Fields</p>
            <p className="mt-0.5 text-xl font-bold text-white">
              {extractedCount} / {PDF_EXTRACTED_FIELD_DEFS.length}
            </p>
          </div>
        </div>
      </div>

      {/* 1. PDF Upload */}
      <Card
        title="1. PDF Upload"
        subtitle="Drag & drop or browse a single or multi-page PDF document (max 20 MB)."
      >
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const droppedFile = e.dataTransfer?.files?.[0];
            if (droppedFile) {
              handleProcessPdfFile(droppedFile);
            }
          }}
          className={`rounded-2xl border-2 border-dashed p-6 text-center transition ${
            isDragging
              ? "border-blue-800 bg-blue-50"
              : "border-slate-300 bg-slate-50 hover:border-slate-500"
          }`}
        >
          <input
            ref={fileInputRef}
            id="guest-pdf-input"
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                handleProcessPdfFile(file);
              }
            }}
          />
          <p className="text-sm font-semibold text-slate-900">
            {selectedPdfFile
              ? `Uploaded PDF: ${selectedPdfFile.name}`
              : "Drag and drop guest PDF document here"}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {selectedPdfFile
              ? `${formatBytes(selectedPdfFile.size)} • ${
                  extractionMeta?.page_count || 1
                } page(s) • Validated PDF`
              : "Supports multi-page text & scanned PDFs (.pdf up to 20 MB)"}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Button type="button" onClick={() => fileInputRef.current?.click()}>
              {selectedPdfFile ? "Replace PDF" : "Browse & Select PDF"}
            </Button>
            {selectedPdfFile && (
              <Button type="button" variant="secondary" onClick={handleRemovePdf}>
                Remove PDF
              </Button>
            )}
          </div>
        </div>

        {pdfError && (
          <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {pdfError}
          </div>
        )}

        {pdfPreviewUrl && (
          <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-4 py-2 text-xs text-white">
              <span className="font-semibold">Multi-Page PDF Preview — {selectedPdfFile?.name}</span>
              <span>{extractionMeta?.page_count ? `${extractionMeta.page_count} page(s)` : "Viewer ready"}</span>
            </div>
            <iframe
              title="Uploaded Guest PDF Preview"
              src={pdfPreviewUrl}
              className="h-72 w-full bg-slate-100"
            />
          </div>
        )}
      </Card>

      {/* 2. Processing Status */}
      <Card
        title="2. Processing Status"
        subtitle="Asynchronous PDF validation, OCR fallback, and Gemini extraction progress."
      >
        <div className="space-y-3">
          <div className="space-y-1">
            <div className="flex justify-between text-xs font-semibold text-slate-700">
              <span>{jobStageLabel}</span>
              <span>{jobProgressPct}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-2.5 rounded-full transition-all duration-300 ${
                  processingStage === "error" ? "bg-rose-600" : "bg-slate-900"
                }`}
                style={{ width: `${jobProgressPct}%` }}
              />
            </div>
          </div>

          {extractionMeta && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
              <span>
                Source: <strong className="text-slate-900">{extractionMeta.pdf_filename}</strong> •{" "}
                Pages: <strong>{extractionMeta.page_count}</strong> •{" "}
                Mode: <strong>{extractionMeta.ocr_used ? "OCR Extracted" : "Text / Native PDF"}</strong>
              </span>
              {extractionMeta.fallback_used && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-900">
                  {extractionMeta.detail || "Local fallback active"}
                </span>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* 3. Extracted Details */}
      <Card
        title="3. Extracted Details"
        subtitle="Automatically populated from the uploaded PDF. Missing details remain null / Not Available."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {PDF_EXTRACTED_FIELD_DEFS.map(({ key, label, type, required }) => {
            const val = profileFields[key] || "";
            const isMissing = !val.trim();
            const source = fieldSources[key];
            const pdfSourceName = extractionMeta?.pdf_filename || selectedPdfFile?.name;

            return (
              <div
                key={key}
                className={`rounded-2xl border p-3.5 ${
                  type === "textarea" ? "sm:col-span-2" : ""
                } ${
                  isMissing
                    ? "border-amber-300 bg-amber-50/40"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor={`extracted-${key}`} className="text-xs font-bold text-slate-800">
                    {label} {required ? "*" : ""}
                  </label>
                  {isMissing ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                      Not Available
                    </span>
                  ) : (
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-950">
                      {source === PROFILE_SOURCES.STAFF_ENTERED
                        ? "Admin Edited"
                        : `Source: ${pdfSourceName || "PDF AI"}`}
                    </span>
                  )}
                </div>

                {type === "textarea" ? (
                  <textarea
                    id={`extracted-${key}`}
                    rows={2}
                    value={val}
                    placeholder="Not Available"
                    onChange={(e) => handleFieldChange(key, e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  />
                ) : (
                  <input
                    id={`extracted-${key}`}
                    type={type}
                    value={val}
                    placeholder="Not Available"
                    onChange={(e) => handleFieldChange(key, e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  />
                )}
              </div>
            );
          })}

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:col-span-2">
            <label htmlFor="extracted-phone" className="mb-1.5 block text-xs font-bold text-slate-800">
              Contact Phone (optional if Email Address is extracted)
            </label>
            <input
              id="extracted-phone"
              type="tel"
              value={profileFields.phone || ""}
              placeholder="Not Available"
              onChange={(e) => handleFieldChange("phone", e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>
      </Card>

      {/* 4. Admin Review / Approve */}
      <Card
        title="4. Admin Review / Approve"
        subtitle="Set appointment details, verify extracted fields, and approve before generating the welcome speech."
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="pdf-host-name" className="mb-1 block text-xs font-semibold text-slate-700">
                Host Name *
              </label>
              <input
                id="pdf-host-name"
                type="text"
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div className="lg:col-span-2">
              <label htmlFor="pdf-visit-purpose" className="mb-1 block text-xs font-semibold text-slate-700">
                Visit Purpose *
              </label>
              <input
                id="pdf-visit-purpose"
                type="text"
                value={visitPurpose}
                onChange={(e) => setVisitPurpose(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="pdf-scheduled-date" className="mb-1 block text-xs font-semibold text-slate-700">
                Appointment Date
              </label>
              <input
                id="pdf-scheduled-date"
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="pdf-scheduled-time" className="mb-1 block text-xs font-semibold text-slate-700">
                Appointment Time &amp; Greeting
              </label>
              <div className="flex gap-2">
                <input
                  id="pdf-scheduled-time"
                  type="time"
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-sm text-slate-900"
                />
                <select
                  aria-label="Greeting Period"
                  value={greetingPeriod}
                  onChange={(e) => setGreetingPeriod(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs font-medium text-slate-900"
                >
                  <option value="Morning">Morning</option>
                  <option value="Afternoon">Afternoon</option>
                  <option value="Evening">Evening</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-900/15 bg-blue-50/70 p-3.5 text-xs">
            <div className="space-y-0.5">
              <p className="font-semibold text-slate-900">
                Source PDF:{" "}
                <span className="font-mono">
                  {extractionMeta?.pdf_filename || selectedPdfFile?.name || "Awaiting PDF upload"}
                </span>{" "}
                • Missing fields: {missingFields.length}
              </p>
              <p className="text-slate-600">
                Review any highlighted fields above, then approve to unlock welcome speech &amp; TTS audio generation.
              </p>
            </div>
            <Button
              type="button"
              variant={aiExtractionApproved ? "primary" : "secondary"}
              onClick={() => {
                setAiExtractionApproved((prev) => !prev);
                setSpeechError("");
              }}
              className={
                aiExtractionApproved
                  ? "bg-emerald-700 text-white hover:bg-emerald-800"
                  : "border-slate-900 text-slate-900"
              }
            >
              {aiExtractionApproved ? "Approved by Admin ✓" : "Approve Extracted Details"}
            </Button>
          </div>
        </div>
      </Card>

      {/* 5. Guest Photo */}
      <Card
        title="5. Guest Photo"
        subtitle="Upload or capture an authorized guest photo (never used for facial recognition)."
      >
        {!photoConsent ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
            <span>
              Photo upload &amp; capture require explicit Photo Consent (enable here or in Section 8).
            </span>
            <Button
              type="button"
              variant="secondary"
              onClick={() => handleTogglePhotoConsent(true)}
            >
              Grant Photo Consent &amp; Add Photo
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <input
              ref={photoFileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleAttachPhoto(file, file.name);
              }}
            />

            {photoPreviewUrl && (
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <img
                  src={photoPreviewUrl}
                  alt="Consented guest preview"
                  className="h-24 w-24 rounded-xl object-cover"
                />
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-slate-900">{photoFilename || "Guest Photo Ready"}</p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => photoFileInputRef.current?.click()}
                      className="px-3 py-1 text-xs"
                    >
                      Replace Photo
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setPhotoBlob(null);
                        setPhotoFilename("");
                        setPhotoPreviewUrl("");
                      }}
                      className="px-3 py-1 text-xs"
                    >
                      Remove Photo
                    </Button>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="secondary"
                onClick={() => photoFileInputRef.current?.click()}
              >
                {photoPreviewUrl ? "Replace Uploaded Photo" : "Upload Guest Photo"}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setShowCameraCapture((prev) => !prev)}
              >
                {showCameraCapture ? "Close Camera" : "Capture via Camera"}
              </Button>
            </div>

            {showCameraCapture && (
              <CameraCapture
                onUploadPhoto={(blob, name) => handleAttachPhoto(blob, name)}
                onClose={() => setShowCameraCapture(false)}
              />
            )}
          </div>
        )}
      </Card>

      {/* 6. Voice Assistant & 7. Speech Preview / Edit */}
      <Card
        title="6. Voice Assistant"
        subtitle="Generate personalized speech, synthesize cached English/Tamil server audio, and preview playback."
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <label className="flex items-center gap-2.5 text-sm font-medium text-slate-900">
              <input
                type="checkbox"
                checked={autoPlayOnArrival}
                onChange={(e) => setAutoPlayOnArrival(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Auto-play personalized welcome audio when arrival is confirmed</span>
            </label>
            <Button
              type="button"
              disabled={!aiExtractionApproved || isGeneratingSpeech}
              onClick={() => handleApproveAndGenerateSpeech(voiceLanguage)}
            >
              {isGeneratingSpeech
                ? "Generating Speech & Audio..."
                : welcomeSpeech
                ? "Regenerate Speech & Audio"
                : "Generate AI Welcome Speech"}
            </Button>
          </div>

          {speechError && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {speechError}
            </div>
          )}

          {speechFallbackUsed && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Generated using grounded reception template without inventing missing details.
            </div>
          )}

          <SynchronizedWelcomePlayer
            speechText={welcomeSpeech}
            language={voiceLanguage}
            onLanguageChange={(nextLang) => {
              setVoiceLanguage(nextLang);
              setVoiceURI("");
              setServerAudioInfo(null);
              if (aiExtractionApproved && welcomeSpeech) {
                handleApproveAndGenerateSpeech(nextLang);
              }
            }}
            rate={voiceRate}
            onRateChange={setVoiceRate}
            voiceURI={voiceURI}
            onVoiceURIChange={(v) => {
              setVoiceURI(v);
              setServerAudioInfo(null);
            }}
            serverAudioUrl={serverAudioInfo?.audio_url || ""}
            serverAudioHash={serverAudioInfo?.audio_hash || ""}
            serverSentenceTimings={serverAudioInfo?.sentence_timings || null}
            serverAudioDuration={serverAudioInfo?.duration_seconds || 0}
            onServerAudioGenerated={(info) => setServerAudioInfo(info)}
            enabled={voiceEnabled}
            onEnabledChange={setVoiceEnabled}
            approvedByAdmin={aiExtractionApproved}
            title="Voice Assistant Controls & Audio Cache"
            syncedTextTitle="Synchronized Sentence Highlight"
          />
        </div>
      </Card>

      {/* 7. Speech Preview / Edit */}
      <Card
        title="7. Speech Preview / Edit"
        subtitle="Edit and approve the final welcome speech text (private contact details are never spoken)."
      >
        {welcomeSpeech ? (
          <div className="space-y-2">
            <label htmlFor="welcome-speech-editor" className="block text-xs font-semibold text-slate-700">
              Final Welcome Speech Script (editable)
            </label>
            <textarea
              id="welcome-speech-editor"
              rows={5}
              value={welcomeSpeech}
              onChange={(e) => {
                setWelcomeSpeech(e.target.value);
                setServerAudioInfo(null);
              }}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            Approve extracted details in Section 4 and click &ldquo;Generate AI Welcome Speech&rdquo; above to preview and edit the final speech.
          </p>
        )}
      </Card>

      {/* 8. Save */}
      <Card
        title="8. Save"
        subtitle="Confirm explicit guest consents and save profile, PDF reference, speech, and cached audio preferences."
      >
        <div className="space-y-4">
          <div className="space-y-3">
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-900">
              <input
                type="checkbox"
                checked={dataProcessingConsent}
                onChange={(e) => setDataProcessingConsent(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300"
              />
              <span>
                <strong className="block text-xs uppercase tracking-wider text-rose-700">
                  Data Processing Consent (Required)
                </strong>
                Guest consents to iGRID Laboratory storing their PDF reference and extracted professional profile for visit onboarding.
              </span>
            </label>

            <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-900">
              <input
                type="checkbox"
                checked={voiceProcessingConsent}
                onChange={(e) => setVoiceProcessingConsent(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300"
              />
              <span>
                <strong className="block text-xs uppercase tracking-wider text-slate-700">
                  Voice &amp; Audio Welcome Consent ({welcomeSpeech.trim() && voiceEnabled ? "Required for Welcome Speech" : "Optional"})
                </strong>
                Guest consents to personalized Text-to-Speech welcome introduction playback upon arrival.
              </span>
            </label>

            <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-900">
              <input
                type="checkbox"
                checked={photoConsent}
                onChange={(e) => handleTogglePhotoConsent(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300"
              />
              <span>
                <strong className="block text-xs uppercase tracking-wider text-slate-700">
                  Guest Photo Storage Consent (Optional)
                </strong>
                Guest consents to displaying their stored badge photo at reception upon check-in (never used for facial recognition).
              </span>
            </label>
          </div>

          {saveError && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              {saveError}
            </div>
          )}

          {savedResult ? (
            <div role="status" className="space-y-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-sm text-emerald-950">
              <p className="text-base font-bold">
                Guest Profile &amp; Voice Welcome Saved Successfully
              </p>
              <p>
                Visitor: <strong>{savedResult.visitor?.full_name}</strong> • Reference:{" "}
                <span className="font-mono font-semibold">{savedResult.visitor?.id}</span> • Visit Status:{" "}
                <strong>{savedResult.visit?.status}</strong>
              </p>
              {savedResult.visitor?.pdf_document_name && (
                <p className="text-xs">
                  Stored PDF: <strong>{savedResult.visitor.pdf_document_name}</strong> (
                  {savedResult.visitor.pdf_page_count} page(s))
                </p>
              )}
              <div className="flex flex-wrap gap-3 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    handleRemovePdf();
                    setSavedResult(null);
                    setDataProcessingConsent(false);
                    setVoiceProcessingConsent(false);
                    handleTogglePhotoConsent(false);
                  }}
                >
                  Register Another Guest PDF
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-slate-600">
                Saves to Visitor History &amp; Admin Approval Queue with cached welcome audio metadata.
              </div>
              <Button type="submit" disabled={isSaving} className="px-6 py-3 text-sm">
                {isSaving ? "Saving Guest Profile..." : "Save Guest Profile & Appointment"}
              </Button>
            </div>
          )}
        </div>
      </Card>
    </form>
  );
}
