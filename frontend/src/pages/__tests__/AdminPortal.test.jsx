import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProvider } from "../../context/AppContext";
import { MainLayout } from "../../layouts/MainLayout";
import * as adminService from "../../services/adminService";
import { clearAuthStorage, setStoredTokens, setStoredUser } from "../../services/authStorage";
import { AdminLoginPage } from "../AdminLoginPage";
import { AdminPortalPage } from "../AdminPortalPage";

vi.mock("../../services/photoService", () => ({
  getVisitorPhotoMeta: vi.fn().mockResolvedValue({
    visitor_id: "visitor-1",
    photo_consent: false,
    retention: { has_photo: false, retention_days: 30 },
  }),
  fetchVisitorPhotoBlob: vi.fn(),
  uploadVisitorPhoto: vi.fn(),
  deleteVisitorPhoto: vi.fn(),
}));

vi.mock("../../services/adminService", async () => {
  const actual = await vi.importActual("../../services/adminService");
  return {
    ...actual,
    loginAdmin: vi.fn(),
    logoutAdmin: vi.fn(),
    fetchCurrentUser: vi.fn(),
    listVisits: vi.fn(),
    getVisitDetail: vi.fn(),
    approveVisit: vi.fn(),
    rejectVisit: vi.fn(),
    checkInVisit: vi.fn(),
    checkOutVisit: vi.fn(),
    listQrPasses: vi.fn(),
    issueQrPass: vi.fn(),
    verifyQrPass: vi.fn(),
    getReportSummary: vi.fn(),
    getTypedReport: vi.fn().mockResolvedValue({
      report_type: "daily",
      total_count: 0,
      results: [],
    }),
    downloadReportCsv: vi.fn(),
    downloadReportPdf: vi.fn(),
    listAuditLogs: vi.fn(),
  };
});

function renderAdminRoutes(initialPath = "/admin") {
  return render(
    <AppProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/admin" element={<AdminPortalPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AppProvider>
  );
}

const SAMPLE_PENDING_VISIT = {
  id: "visit-1",
  visitor: {
    id: "visitor-1",
    full_name: "Priya Menon",
    email: "priya@example.test",
    phone: "+91-98765-43210",
    organization: "IIT Madras",
    host_name: "Dr. Anand",
    profile_source: "GEMINI_EXTRACTED",
    photo_consent: false,
    data_processing_consent: true,
    status: "ACTIVE",
  },
  purpose: "Microgrid inverter testing",
  purpose_category: "RESEARCH_COLLABORATION",
  follow_up_notes: "",
  ai_summary: "",
  scheduled_date: null,
  check_in_time: null,
  check_out_time: null,
  status: "PENDING",
  qr_passes: [],
  consents: [
    {
      id: "consent-1",
      data_processing_consent: true,
      voice_processing_consent: true,
      photo_consent: false,
      consent_text_version: "v1.0",
    },
  ],
  possible_duplicates: [
    {
      visitor_id: "visitor-old",
      full_name: "Priya Menon",
      organization: "IIT Madras",
      match_reasons: ["email"],
    },
  ],
  created_at: "2026-12-11T09:00:00Z",
};

describe("GUESTRA Admin Portal", () => {
  beforeEach(() => {
    clearAuthStorage();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    clearAuthStorage();
  });

  it("redirects unauthenticated users to /admin/login and signs in to load visits", async () => {
    const user = userEvent.setup();
    const adminUser = {
      id: "user-1",
      username: "admin_lead",
      role: "ADMIN",
      permissions: [
        "full_access",
        "approve_visitors",
        "scan_qr_codes",
        "checkin_checkout_visitors",
        "view_reports",
        "view_audit_logs",
      ],
    };

    adminService.loginAdmin.mockResolvedValueOnce({
      access: "access-token-123",
      refresh: "refresh-token-123",
      user: adminUser,
    });
    adminService.listVisits.mockResolvedValue({
      count: 1,
      results: [SAMPLE_PENDING_VISIT],
    });
    adminService.getVisitDetail.mockResolvedValue(SAMPLE_PENDING_VISIT);

    renderAdminRoutes("/admin");

    expect(await screen.findByText(/Staff & Admin Sign In/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Username/i), "admin_lead");
    await user.type(screen.getByLabelText(/Password/i), "StrongPass!123");
    await user.click(screen.getByRole("button", { name: /^Sign In$/i }));

    expect(await screen.findByText(/GUESTRA Staff Portal/i)).toBeInTheDocument();
    expect(await screen.findByText(/Possible Duplicate Profile/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Microgrid inverter testing/i).length).toBeGreaterThanOrEqual(2);
  });

  it("allows ADMIN to approve a pending visit and displays the signed QR pass token", async () => {
    const user = userEvent.setup();
    const adminUser = {
      id: "user-1",
      username: "admin_lead",
      role: "ADMIN",
      permissions: ["full_access", "approve_visitors", "scan_qr_codes", "view_reports", "view_audit_logs"],
    };
    setStoredTokens({ access: "access-1", refresh: "refresh-1" });
    setStoredUser(adminUser);

    adminService.fetchCurrentUser.mockResolvedValue(adminUser);
    adminService.listVisits.mockResolvedValue({ count: 1, results: [SAMPLE_PENDING_VISIT] });
    adminService.getVisitDetail.mockResolvedValue(SAMPLE_PENDING_VISIT);
    adminService.approveVisit.mockResolvedValue({
      visit: { ...SAMPLE_PENDING_VISIT, status: "APPROVED" },
      qr_pass: {
        id: "qr-1",
        secure_token: "v1.abcd1234.nonce99.sigXYZ",
        expires_at: "2026-12-11T21:00:00Z",
      },
    });

    renderAdminRoutes("/admin");

    const approveButton = await screen.findByRole("button", { name: /Approve Visit/i });
    await user.click(approveButton);

    await waitFor(() => {
      expect(adminService.approveVisit).toHaveBeenCalledWith(
        "visit-1",
        expect.objectContaining({ issue_qr: true })
      );
    });
    expect(await screen.findByText("v1.abcd1234.nonce99.sigXYZ")).toBeInTheDocument();
  });

  it("scopes SECURITY_STAFF to approved visits & QR verification and checks in via QR token", async () => {
    const user = userEvent.setup();
    const securityUser = {
      id: "user-sec",
      username: "gate_officer",
      role: "SECURITY_STAFF",
      permissions: ["view_approved_visitors", "scan_qr_codes", "checkin_checkout_visitors"],
    };
    setStoredTokens({ access: "access-sec", refresh: "refresh-sec" });
    setStoredUser(securityUser);

    adminService.fetchCurrentUser.mockResolvedValue(securityUser);
    adminService.listVisits.mockResolvedValue({ count: 0, results: [] });
    adminService.listQrPasses.mockResolvedValue([
      {
        id: "qr-1",
        visitor_name: "Priya Menon",
        host_name: "Dr. Anand",
        visit_status: "APPROVED",
        token_preview: "...sigXYZ",
        expires_at: "2026-12-11T21:00:00Z",
        is_used: false,
        is_expired: false,
      },
    ]);
    adminService.verifyQrPass.mockResolvedValue({
      valid: true,
      reason: "ok",
      detail: "Visitor checked in via QR pass.",
      checked_in: true,
      qr_pass: {
        id: "qr-1",
        visitor_name: "Priya Menon",
        host_name: "Dr. Anand",
        visit_status: "CHECKED_IN",
      },
    });

    renderAdminRoutes("/admin");

    expect(await screen.findByRole("button", { name: /QR Verification/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reports & Exports/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Audit Logs/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /QR Verification/i }));
    const tokenInput = await screen.findByLabelText(/Scan or paste visitor QR pass token/i);
    await user.type(tokenInput, "v1.abcd1234.nonce99.sigXYZ");
    await user.click(screen.getByRole("button", { name: /Verify & Check In Visitor/i }));

    expect(await screen.findByText(/Visitor checked in via QR pass\./i)).toBeInTheDocument();
    expect(adminService.verifyQrPass).toHaveBeenCalledWith({
      token: "v1.abcd1234.nonce99.sigXYZ",
      consumeCheckin: true,
    });
  });

  it("enforces read-only UI for AUDITOR and renders Reports & Audit Logs", async () => {
    const user = userEvent.setup();
    const auditorUser = {
      id: "user-aud",
      username: "compliance_auditor",
      role: "AUDITOR",
      permissions: ["view_audit_logs", "view_compliance_records"],
    };
    setStoredTokens({ access: "access-aud", refresh: "refresh-aud" });
    setStoredUser(auditorUser);

    adminService.fetchCurrentUser.mockResolvedValue(auditorUser);
    adminService.listVisits.mockResolvedValue({ count: 1, results: [SAMPLE_PENDING_VISIT] });
    adminService.getVisitDetail.mockResolvedValue(SAMPLE_PENDING_VISIT);
    adminService.getReportSummary.mockResolvedValue({
      total_visits: 4,
      status_counts: {
        PENDING: 1,
        APPROVED: 2,
        CHECKED_IN: 1,
        CHECKED_OUT: 0,
        REJECTED: 0,
      },
      by_category: [{ purpose_category: "RESEARCH_COLLABORATION", count: 4 }],
      daily_counts: [{ date: "2026-12-11", count: 4 }],
      consent_metrics: { total_active_consents: 4, voice_opt_ins: 3, photo_opt_ins: 1 },
      recent_visits: [],
    });
    adminService.listAuditLogs.mockResolvedValue({
      count: 1,
      results: [
        {
          id: "audit-1",
          action: "LOGIN_SUCCESS",
          entity_type: "User",
          entity_id: "user-1",
          actor_username: "admin_lead",
          actor_role: "ADMIN",
          ip_address: "127.0.0.1",
          metadata: { role: "ADMIN" },
          created_at: "2026-12-11T09:30:00Z",
        },
      ],
    });

    renderAdminRoutes("/admin");

    expect(await screen.findByText(/Auditor view is strictly read-only/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve Visit/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Reports & Exports/i }));
    expect(await screen.findByText("Total Visits")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Export CSV/i }));
    await user.click(screen.getByRole("button", { name: /Export PDF/i }));
    expect(adminService.downloadReportCsv).toHaveBeenCalledTimes(1);
    expect(adminService.downloadReportPdf).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /Audit Logs/i }));
    expect(await screen.findByText("LOGIN_SUCCESS")).toBeInTheDocument();
  });
});
