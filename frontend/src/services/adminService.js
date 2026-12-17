import apiClient from "./apiClient";

function cleanParams(params = {}) {
  const cleaned = {};
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      cleaned[key] = value;
    }
  });
  return cleaned;
}

export async function loginAdmin({ username, password }) {
  const response = await apiClient.post("/auth/login/", { username, password });
  return response.data;
}

export async function logoutAdmin(refresh) {
  const response = await apiClient.post("/auth/logout/", { refresh });
  return response.data;
}

export async function fetchCurrentUser() {
  const response = await apiClient.get("/auth/me/");
  return response.data;
}

export async function listVisits(filters = {}) {
  const response = await apiClient.get("/v1/visits/", {
    params: cleanParams(filters),
  });
  return response.data;
}

export async function getVisitDetail(visitId) {
  const response = await apiClient.get(`/v1/visits/${visitId}/`);
  return response.data;
}

export async function approveVisit(visitId, payload = {}) {
  const response = await apiClient.post(`/v1/visits/${visitId}/approve/`, payload);
  return response.data;
}

export async function rejectVisit(visitId, reason = "") {
  const response = await apiClient.post(`/v1/visits/${visitId}/reject/`, { reason });
  return response.data;
}

export async function checkInVisit(visitId) {
  const response = await apiClient.post(`/v1/visits/${visitId}/check-in/`, {});
  return response.data;
}

export async function checkOutVisit(visitId, followUpNotes = null) {
  const response = await apiClient.post(`/v1/visits/${visitId}/check-out/`, {
    follow_up_notes: followUpNotes,
  });
  return response.data;
}

export async function summarizeNotes(notes, visitPurpose = "") {
  const response = await apiClient.post("/ai/summarize-notes/", {
    notes,
    visit_purpose: visitPurpose,
  });
  return response.data;
}

export async function listQrPasses(filters = {}) {
  const response = await apiClient.get("/v1/qrpasses/", {
    params: cleanParams(filters),
  });
  return response.data;
}

export async function issueQrPass(visitId, expiresHours = 12) {
  const response = await apiClient.post("/v1/qrpasses/issue/", {
    visit_id: visitId,
    expires_hours: expiresHours,
  });
  return response.data;
}

export async function verifyQrPass({ token, consumeCheckin = false }) {
  const response = await apiClient.post("/v1/qrpasses/verify/", {
    token,
    consume_checkin: consumeCheckin,
  });
  return response.data;
}

export async function getReportSummary(filters = {}) {
  const response = await apiClient.get("/reports/summary/", {
    params: cleanParams(filters),
  });
  return response.data;
}

const REPORT_ENDPOINT_MAP = {
  daily: "/reports/daily/",
  monthly: "/reports/monthly/",
  check_in_out: "/reports/check-in-out/",
  currently_inside: "/reports/currently-inside/",
  visit_purpose: "/reports/purpose/",
  organization: "/reports/organization/",
  audit_activity: "/reports/audit-activity/",
};

export async function getTypedReport(reportType = "daily", filters = {}) {
  const endpoint = REPORT_ENDPOINT_MAP[reportType] || "/reports/daily/";
  const response = await apiClient.get(endpoint, {
    params: cleanParams(filters),
  });
  return response.data;
}

function buildDatedReportFilename(reportType = "daily", ext = "csv") {
  const today = new Date().toISOString().slice(0, 10);
  const safeType = String(reportType || "daily").replaceAll("_", "-");
  return `guestra-${safeType}-report-${today}.${ext}`;
}

function triggerBlobDownload(blobData, filename) {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const blobUrl = window.URL.createObjectURL(new Blob([blobData]));
  const link = document.createElement("a");
  link.href = blobUrl;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
}

export async function downloadReportCsv(filters = {}) {
  const reportType = filters.report_type || "daily";
  const response = await apiClient.get("/reports/export/csv/", {
    params: cleanParams(filters),
    responseType: "blob",
  });
  triggerBlobDownload(response.data, buildDatedReportFilename(reportType, "csv"));
  return response.data;
}

export async function downloadReportPdf(filters = {}) {
  const reportType = filters.report_type || "daily";
  const response = await apiClient.get("/reports/export/pdf/", {
    params: cleanParams(filters),
    responseType: "blob",
  });
  triggerBlobDownload(response.data, buildDatedReportFilename(reportType, "pdf"));
  return response.data;
}

export async function listAuditLogs(filters = {}) {
  const response = await apiClient.get("/v1/auditlogs/", {
    params: cleanParams(filters),
  });
  return response.data;
}

export async function listPendingAdminVisitors(filters = {}) {
  const response = await apiClient.get("/admin/visitors/pending/", {
    params: cleanParams(filters),
  });
  return response.data;
}

export async function listApprovalHistory(filters = {}) {
  const response = await apiClient.get("/admin/visitors/history/", {
    params: cleanParams(filters),
  });
  return response.data;
}

export async function getAdminVisitorDetail(visitorId, visitId = "") {
  const response = await apiClient.get(`/admin/visitors/${visitorId}/`, {
    params: cleanParams({ visit_id: visitId }),
  });
  return response.data;
}

export async function approveAdminVisitor(visitorId, payload = { confirm: true }, visitId = "") {
  const response = await apiClient.post(`/admin/visitors/${visitorId}/approve/`, payload, {
    params: cleanParams({ visit_id: visitId }),
  });
  return response.data;
}

export async function rejectAdminVisitor(visitorId, reason, visitId = "") {
  const response = await apiClient.post(
    `/admin/visitors/${visitorId}/reject/`,
    { reason },
    { params: cleanParams({ visit_id: visitId }) }
  );
  return response.data;
}

export async function generateQrPass(visitId, expiresHours = 12) {
  const response = await apiClient.post(`/qrpasses/${visitId}/generate/`, {
    expires_hours: expiresHours,
  });
  return response.data;
}

export async function downloadQrPassPdf(visitId) {
  const response = await apiClient.get(`/qrpasses/${visitId}/download/`, {
    responseType: "blob",
  });
  triggerBlobDownload(response.data, `guestra-qrpass-${visitId}.pdf`);
  return response.data;
}

export async function scanSecurityQr(token) {
  const response = await apiClient.post("/security/scan-qr/", { token });
  return response.data;
}

export async function securityCheckIn({ token = "", visitId = null }) {
  const response = await apiClient.post("/security/check-in/", {
    token,
    visit_id: visitId,
  });
  return response.data;
}

export async function securityCheckOut({ visitId = null, token = "", followUpNotes = "" }) {
  const response = await apiClient.post("/security/check-out/", {
    visit_id: visitId,
    token,
    follow_up_notes: followUpNotes,
  });
  return response.data;
}

export async function getStaffDashboardSummary() {
  const response = await apiClient.get("/staff/dashboard/summary/");
  return response.data;
}

export async function listStaffDashboardVisits(filters = {}) {
  const response = await apiClient.get("/staff/dashboard/visits/", {
    params: cleanParams(filters),
  });
  return response.data;
}

export async function getStaffVisitorHistory(visitorId) {
  const response = await apiClient.get(`/staff/dashboard/visitors/${visitorId}/history/`);
  return response.data;
}

export async function fetchVisitorPdfBlob(visitorId) {
  const response = await apiClient.get(`/visitors/${visitorId}/pdf/`, {
    responseType: "blob",
  });
  return response.data;
}

export async function markWelcomePlayed(visitId) {
  const response = await apiClient.post(`/v1/visits/${visitId}/mark-welcome-played/`, {});
  return response.data;
}

export async function listReceptionQueue() {
  const response = await apiClient.get("/v1/visits/reception-queue/");
  return response.data;
}

export async function confirmReceptionArrival(visitId) {
  const response = await apiClient.post(`/v1/visits/${visitId}/confirm-arrival/`, {});
  return response.data;
}

export async function downloadStaffHistoryCsv(filters = {}) {
  const response = await apiClient.get("/staff/dashboard/export/csv/", {
    params: cleanParams(filters),
    responseType: "blob",
  });
  const today = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(response.data, `guestra-visitor-history-${today}.csv`);
  return response.data;
}
