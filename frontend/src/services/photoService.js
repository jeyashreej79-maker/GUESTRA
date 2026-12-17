import apiClient from "./apiClient";

export async function getVisitorPhotoMeta(visitorId) {
  const response = await apiClient.get(`/visitors/${visitorId}/photo/`, {
    params: { meta: 1 },
  });
  return response.data;
}

export async function fetchVisitorPhotoBlob(visitorId) {
  const response = await apiClient.get(`/visitors/${visitorId}/photo/`, {
    responseType: "blob",
  });
  return response.data;
}

export async function uploadVisitorPhoto(visitorId, fileOrBlob, filename = "visitor-photo.jpg") {
  const formData = new FormData();
  formData.append("photo", fileOrBlob, filename);
  const response = await apiClient.post(`/visitors/${visitorId}/photo/`, formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
  return response.data;
}

export async function deleteVisitorPhoto(visitorId, reason = "manual_deletion") {
  const response = await apiClient.delete(`/visitors/${visitorId}/photo/`, {
    params: { reason },
  });
  return response.data;
}
