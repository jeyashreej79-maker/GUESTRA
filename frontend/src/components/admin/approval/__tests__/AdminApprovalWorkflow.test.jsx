import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as adminService from "../../../../services/adminService";
import { AdminApprovalWorkflow } from "../AdminApprovalWorkflow";

vi.mock("../../../../services/adminService", () => ({
  listPendingAdminVisitors: vi.fn(),
  listApprovalHistory: vi.fn(),
  getAdminVisitorDetail: vi.fn(),
  approveAdminVisitor: vi.fn(),
  rejectAdminVisitor: vi.fn(),
}));

const PENDING_ITEM = {
  id: "vis-1",
  visitor_id: "vis-1",
  visit_id: "visit-1",
  visitor: {
    id: "vis-1",
    full_name: "Lakshmi Narayan",
    email: "lakshmi@example.test",
    phone: "+91-98765-11122",
    organization: "NIT Trichy",
    host_name: "Dr. Anand",
    profile_source: "GEMINI_EXTRACTED",
    status: "ACTIVE",
  },
  visit: {
    id: "visit-1",
    purpose: "Power inverter harmonics test",
    purpose_category: "RESEARCH_COLLABORATION",
    follow_up_notes: "",
    status: "PENDING",
  },
  consent_status: {
    has_active_consent: true,
    data_processing_consent: true,
    voice_processing_consent: true,
    photo_consent: false,
    consent_text_version: "v1.0-en",
    consent_timestamp: "2026-12-11T09:00:00Z",
  },
  field_sources_resolved: {
    full_name: "GUEST_SPOKEN",
    organization: "GEMINI_EXTRACTED",
    host_name: "GUEST_SPOKEN",
    purpose: "GEMINI_EXTRACTED",
    email: "GUEST_TYPED",
    phone: "GUEST_TYPED",
    follow_up_notes: "NOT_PROVIDED",
  },
  gemini_extracted_fields: ["organization", "purpose"],
  has_gemini_extracted: true,
  possible_duplicates: [],
  can_approve: true,
  can_reject: true,
  is_expired: false,
  is_deleted_or_inactive: false,
};

describe("GUESTRA Admin Approval Workflow (7 Screens)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("navigates Dashboard -> Pending List -> Visitor Detail -> Approve Screen (requiring confirmation) and shows QR pass", async () => {
    const user = userEvent.setup();
    adminService.listPendingAdminVisitors.mockResolvedValue({
      count: 1,
      results: [PENDING_ITEM],
    });
    adminService.listApprovalHistory.mockResolvedValue({ count: 0, results: [] });
    adminService.getAdminVisitorDetail.mockResolvedValue(PENDING_ITEM);
    adminService.approveAdminVisitor.mockResolvedValue({
      ...PENDING_ITEM,
      visit: { ...PENDING_ITEM.visit, status: "APPROVED" },
      can_approve: false,
      issued_qr_pass: {
        id: "qr-101",
        secure_token: "v1.qr101.nonce1.sig1",
      },
    });

    render(<AdminApprovalWorkflow />);

    // 1. Admin Dashboard
    expect(await screen.findByText(/Awaiting Admin Decision/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Open Pending Visitor List/i }));

    // 2. Pending Visitor List
    expect(screen.getByRole("heading", { name: /Pending Visitor List/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /View Details/i }));

    // 3. Visitor Detail Screen (consent status, per-field source, Gemini fields)
    expect(await screen.findByText(/Visitor Detail & Field Provenance/i)).toBeInTheDocument();
    expect(screen.getByText(/Gemini-Extracted Details:/i)).toBeInTheDocument();
    expect(screen.getByText(/Consent Status Before Approval/i)).toBeInTheDocument();
    expect(screen.getAllByText("GUEST_TYPED").length).toBe(2);

    // 4. Approve Visitor Screen requires explicit confirmation checkbox
    await user.click(screen.getByRole("button", { name: /Review & Approve Visitor/i }));
    await user.click(screen.getByRole("button", { name: /Confirm Final Approval & Generate QR/i }));
    expect(adminService.approveAdminVisitor).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Please check the confirmation box before final approval/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Confirm Final Approval & Generate QR/i }));

    await waitFor(() => {
      expect(adminService.approveAdminVisitor).toHaveBeenCalledWith(
        "vis-1",
        expect.objectContaining({ confirm: true, issue_qr: true }),
        "visit-1"
      );
    });
    expect(await screen.findByText("v1.qr101.nonce1.sig1")).toBeInTheDocument();
  });

  it("enforces mandatory rejection reason in RejectionReasonDialog and displays Approval History", async () => {
    const user = userEvent.setup();
    adminService.listPendingAdminVisitors.mockResolvedValue({
      count: 1,
      results: [PENDING_ITEM],
    });
    adminService.listApprovalHistory.mockResolvedValue({
      count: 1,
      results: [
        {
          ...PENDING_ITEM,
          visit: { ...PENDING_ITEM.visit, status: "REJECTED" },
          decision_actor: "appr_admin",
          decision_at: "2026-12-11T10:00:00Z",
          rejection_reason: "Host away on travel",
        },
      ],
    });
    adminService.getAdminVisitorDetail.mockResolvedValue(PENDING_ITEM);
    adminService.rejectAdminVisitor.mockResolvedValue({
      ...PENDING_ITEM,
      visit: { ...PENDING_ITEM.visit, status: "REJECTED" },
    });

    render(<AdminApprovalWorkflow />);

    await user.click(await screen.findByRole("button", { name: /Open Pending Visitor List/i }));
    await user.click(screen.getByRole("button", { name: /^Reject$/i }));

    // 5 & 6. Reject Visitor Screen + Rejection Reason Dialog
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Confirm Rejection/i }));
    expect(adminService.rejectAdminVisitor).not.toHaveBeenCalled();
    expect(screen.getByText(/Rejection reason is mandatory\./i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Rejection Reason \*/i), "Host away on travel");
    await user.click(screen.getByRole("button", { name: /Confirm Rejection/i }));

    await waitFor(() => {
      expect(adminService.rejectAdminVisitor).toHaveBeenCalledWith(
        "vis-1",
        "Host away on travel",
        "visit-1"
      );
    });
    expect(await screen.findByText(/Visitor Request Rejected/i)).toBeInTheDocument();

    // 7. Approval History Screen
    await user.click(screen.getByRole("button", { name: /Approval History/i }));
    expect(await screen.findByText(/Rejected: Host away on travel/i)).toBeInTheDocument();
    expect(screen.getByText("appr_admin")).toBeInTheDocument();
  });
});
