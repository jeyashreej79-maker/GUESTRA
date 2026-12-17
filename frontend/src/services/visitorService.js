import apiClient from "./apiClient";

/**
 * Send ONLY text input (never raw audio) to the backend Gemini extraction endpoint.
 */
export async function extractVisitorDetails({
  text,
  language = "en",
  inputSource = "GEMINI_EXTRACTED",
  voiceProcessingConsent = null,
  existingFields = {},
  existingSources = {},
}) {
  const payload = {
    text,
    language,
    input_source: inputSource,
    existing_fields: existingFields,
    existing_sources: existingSources,
  };
  if (voiceProcessingConsent !== null) {
    payload.voice_processing_consent = voiceProcessingConsent;
  }
  const response = await apiClient.post("/ai/extract-visitor-details/", payload);
  return response.data;
}

/**
 * Submit confirmed guest registration with explicit consent flags to the Django backend.
 * Supports JSON payloads or FormData (when uploading a consented photo alongside registration).
 */
export async function registerVisitor(registrationPayload) {
  const isFormData =
    typeof FormData !== "undefined" && registrationPayload instanceof FormData;
  const response = await apiClient.post(
    "/visitors/register/",
    registrationPayload,
    isFormData
      ? { headers: { "Content-Type": "multipart/form-data" } }
      : undefined
  );
  return response.data;
}

/**
 * Upload a guest PDF document for async Gemini/OCR 14-field profile extraction,
 * polling /api/ai/pdf-jobs/<job_id>/ until completion while reporting progress.
 */
export async function extractPdfGuestProfile({ pdfFile, language = "en", onProgress }) {
  const formData = new FormData();
  formData.append("pdf", pdfFile);
  formData.append("language", language);
  const response = await apiClient.post("/ai/extract-pdf-profile/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 60000,
  });

  const initial = response.data;
  if (!initial?.job_id || (initial.status === "COMPLETED" && initial.result)) {
    onProgress?.({ progress_pct: 100, stage_label: "Extraction complete", status: "COMPLETED" });
    return initial.result ? { ...initial.result, job_id: initial.job_id } : initial;
  }

  onProgress?.({
    progress_pct: initial.progress_pct ?? 20,
    stage_label: initial.stage_label || "Processing PDF...",
    status: initial.status || "PENDING",
  });

  // Poll async extraction job until COMPLETED or FAILED (up to 90s)
  for (let attempt = 0; attempt < 180; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 450));
    const pollRes = await apiClient.get(`/ai/pdf-jobs/${initial.job_id}/`);
    const job = pollRes.data;
    onProgress?.({
      progress_pct: job.progress_pct ?? 50,
      stage_label: job.stage_label || "Analyzing document...",
      status: job.status,
    });
    if (job.status === "COMPLETED" && job.result) {
      return { ...job.result, job_id: job.job_id };
    }
    if (job.status === "FAILED") {
      throw new Error(job.error_message || "PDF extraction job failed.");
    }
  }
  throw new Error("PDF extraction timed out while waiting for background processing.");
}

/**
 * Fetch available English and Tamil server-side TTS voices.
 */
export async function getWelcomeVoices() {
  const response = await apiClient.get("/ai/voices/");
  return response.data;
}

/**
 * Generate or retrieve cached server-side TTS audio and sentence timings.
 */
export async function generateWelcomeAudio({
  text,
  language = "en",
  voice = "",
  approvedByAdmin = true,
}) {
  const response = await apiClient.post(
    "/ai/generate-welcome-audio/",
    {
      text,
      language,
      voice,
      approved_by_admin: Boolean(approvedByAdmin),
    },
    { timeout: 45000 }
  );
  return response.data;
}

/**
 * Generate a personalized welcome speech using Gemini strictly from admin-approved profile data.
 */
export async function generateWelcomeSpeech({
  approvedProfile,
  approvedByAdmin,
  language = "en",
  greetingPeriod = "Morning",
}) {
  const response = await apiClient.post("/ai/generate-welcome-speech/", {
    approved_profile: approvedProfile,
    approved_by_admin: Boolean(approvedByAdmin),
    language,
    greeting_period: greetingPeriod,
  });
  return response.data;
}

/**
 * Upload a consented single camera frame for privacy-guarded Gemini Vision analysis.
 */
export async function analyzeVisitorImage({
  imageBlob,
  filename = "camera-capture.jpg",
  photoProcessingConsent,
  documentProcessingConsent = false,
  photoStorageConsent = false,
  language = "en",
}) {
  const formData = new FormData();
  formData.append("image", imageBlob, filename);
  formData.append("photo_processing_consent", String(Boolean(photoProcessingConsent)));
  formData.append("document_processing_consent", String(Boolean(documentProcessingConsent)));
  formData.append("photo_storage_consent", String(Boolean(photoStorageConsent)));
  formData.append("language", language);

  const response = await apiClient.post("/ai/analyze-visitor-image/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
}

/**
 * Confirm and save guest-verified details from the camera/OCR onboarding flow.
 */
export async function confirmImageDetails(payload) {
  const response = await apiClient.post("/visitors/confirm-image-details/", payload);
  return response.data;
}

/**
 * Delete a temporary captured camera image from backend temporary storage.
 */
export async function deleteTemporaryImage(targetId, token = "") {
  const headers = token ? { "X-Temporary-Image-Token": token } : {};
  const response = await apiClient.delete(`/visitors/${targetId}/temporary-image/`, {
    headers,
  });
  return response.data;
}

/**
 * Automatic <=120-second consented visitor capture verification pipeline.
 */
export async function processVisitorCapture({
  imageBlob,
  filename = "visitor-capture.jpg",
  photoConsent,
  qrToken = "",
  visitorId = "",
  photoStorageConsent = false,
  signal,
}) {
  const formData = new FormData();
  formData.append("image", imageBlob, filename);
  formData.append("photo_consent", String(Boolean(photoConsent)));
  if (qrToken) {
    formData.append("qr_token", qrToken);
  }
  if (visitorId) {
    formData.append("visitor_id", visitorId);
  }
  formData.append("photo_storage_consent", String(Boolean(photoStorageConsent)));

  const response = await apiClient.post("/ai/process-visitor-capture/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 120000,
    signal,
  });
  return response.data;
}

/**
 * Query OpenCV person-detection model readiness on the backend.
 */
export async function getPersonDetectorStatus() {
  const response = await apiClient.get("/ai/detect-person-presence/", {
    timeout: 5000,
  });
  return response.data;
}

/**
 * Optional backend OpenCV/Pillow non-identifying person-presence check.
 */
export async function detectPersonPresence({
  imageBlob,
  filename = "presence-frame.jpg",
  signal,
}) {
  const formData = new FormData();
  formData.append("image", imageBlob, filename);
  const response = await apiClient.post("/ai/detect-person-presence/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 10000,
    signal,
  });
  return response.data;
}
