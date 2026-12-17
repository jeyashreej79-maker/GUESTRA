import apiClient from "./apiClient";

export async function createConsent({
  visitorId,
  dataProcessingConsent,
  voiceProcessingConsent = false,
  photoConsent = false,
  consentTextVersion = "v1.0",
  voiceRecordingRequested = false,
  photoCaptureRequested = false,
}) {
  const response = await apiClient.post("/consents/", {
    visitor_id: visitorId,
    data_processing_consent: Boolean(dataProcessingConsent),
    voice_processing_consent: Boolean(voiceProcessingConsent),
    photo_consent: Boolean(photoConsent),
    consent_text_version: consentTextVersion,
    voice_recording_requested: Boolean(voiceRecordingRequested),
    photo_capture_requested: Boolean(photoCaptureRequested),
  });
  return response.data;
}

export async function getConsentHistory(visitorId) {
  const response = await apiClient.get(`/consents/${visitorId}/`);
  return response.data;
}

export async function withdrawConsent(visitorId, { consentTypes, reason = "" }) {
  const response = await apiClient.post(`/consents/${visitorId}/withdraw/`, {
    consent_types: consentTypes,
    reason,
  });
  return response.data;
}

export async function createDataRequest({ visitorId, requestType, reason }) {
  const response = await apiClient.post("/data-requests/", {
    visitor_id: visitorId,
    request_type: requestType,
    reason,
  });
  return response.data;
}

export async function listDataRequests(filters = {}) {
  const params = {};
  Object.entries(filters).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      params[k] = v;
    }
  });
  const response = await apiClient.get("/data-requests/", { params });
  return response.data;
}

export async function resolveDataRequest(requestId, { status, resolutionNote = "" }) {
  const response = await apiClient.post(`/data-requests/${requestId}/resolve/`, {
    status,
    resolution_note: resolutionNote,
  });
  return response.data;
}

export async function recordPhotoConsent({
  visitorId = null,
  photoProcessingConsent,
  documentProcessingConsent = false,
  photoStorageConsent = false,
  consentTextVersion = "v1.0-camera",
}) {
  const payload = {
    photo_processing_consent: Boolean(photoProcessingConsent),
    document_processing_consent: Boolean(documentProcessingConsent),
    photo_storage_consent: Boolean(photoStorageConsent),
    consent_text_version: consentTextVersion,
  };
  if (visitorId) {
    payload.visitor_id = visitorId;
  }
  const response = await apiClient.post("/consents/photo/", payload);
  return response.data;
}
