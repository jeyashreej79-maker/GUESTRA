import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as adminService from "../../../services/adminService";
import { StaffDashboard } from "../StaffDashboard";

vi.mock("../../../services/adminService", () => ({
  getStaffDashboardSummary: vi.fn(),
  listStaffDashboardVisits: vi.fn(),
  getStaffVisitorHistory: vi.fn(),
}));

const ADMIN_SUMMARY = {
  role: "ADMIN",
  permissions: {
    can_view_audit_activity: true,
    can_view_pending: true,
    can_view_rejected: true,
    can_view_contact_pii: true,
  },
  total_visitors_today: 12,
  pending_approvals: 3,
  currently_inside: 2,
  completed_visits: 6,
  rejected_visits: 1,
  purpose_summary: [{ purpose_category: "RESEARCH_COLLABORATION", count: 8 }],
  recent_activity: [
    {
      id: "log-1",
      action: "VISIT_APPROVED",
      actor_username: "admin_lead",
      entity_type: "Visit",
      created_at: "2026-12-11T09:30:00Z",
    },
  ],
};

const PAGE_1_VISITS = {
  count: 15,
  page: 1,
  page_size: 10,
  total_pages: 2,
  has_next: true,
  has_previous: false,
  results: [
    {
      id: "visit-1",
      visitor_id: "vis-1",
      full_name: "Asha Menon",
      email: "asha@example.test",
      phone: "+91-98765-11111",
      organization: "IISc",
      host_name: "Dr. Anand",
      profile_source: "GEMINI_EXTRACTED",
      consent_status: {
        data_processing_consent: true,
        voice_processing_consent: true,
        photo_consent: false,
      },
      purpose: "Grid protection audit",
      purpose_category: "RESEARCH_COLLABORATION",
      status: "CHECKED_IN",
      check_in_time: "2026-12-11T09:15:00Z",
      check_out_time: null,
      visit_history_count: 2,
    },
  ],
};

describe("GUESTRA StaffDashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders all 7 dashboard sections, supports server-side filtering, pagination, and visit history", async () => {
    const user = userEvent.setup();
    adminService.getStaffDashboardSummary.mockResolvedValue(ADMIN_SUMMARY);
    adminService.listStaffDashboardVisits
      .mockResolvedValueOnce(PAGE_1_VISITS)
      .mockResolvedValueOnce({ ...PAGE_1_VISITS, page: 2, has_next: false, has_previous: true })
      .mockResolvedValueOnce({
        count: 0,
        page: 1,
        page_size: 10,
        total_pages: 1,
        has_next: false,
        has_previous: false,
        results: [],
      });
    adminService.getStaffVisitorHistory.mockResolvedValue({
      visitor: { id: "vis-1", full_name: "Asha Menon", profile_source: "GEMINI_EXTRACTED" },
      consent_status: { data_processing_consent: true },
      visit_history: [
        {
          id: "visit-1",
          purpose: "Grid protection audit",
          purpose_category: "RESEARCH_COLLABORATION",
          status: "CHECKED_IN",
          check_in_time: "2026-12-11T09:15:00Z",
          check_out_time: null,
        },
      ],
    });

    render(<StaffDashboard />);

    // 7 dashboard sections rendered
    expect(await screen.findByText("Total Visitors Today")).toBeInTheDocument();
    expect(screen.getByText("Pending Approvals")).toBeInTheDocument();
    expect(screen.getByText("Currently Inside")).toBeInTheDocument();
    expect(screen.getByText("Completed Visits")).toBeInTheDocument();
    expect(screen.getByText("Rejected Visits")).toBeInTheDocument();
    expect(screen.getByText("Visit Purpose Summary")).toBeInTheDocument();
    expect(screen.getByText("Recent Activity")).toBeInTheDocument();
    expect(screen.getByText("VISIT_APPROVED")).toBeInTheDocument();

    // Row details: consent, profile source, PII
    expect(await screen.findByText("Asha Menon")).toBeInTheDocument();
    expect(screen.getByText("GEMINI_EXTRACTED")).toBeInTheDocument();
    expect(screen.getByText("asha@example.test")).toBeInTheDocument();

    // Visit History drawer
    await user.click(screen.getByRole("button", { name: /Visit History \(2\)/i }));
    expect(await screen.findByText("Visit History: Asha Menon")).toBeInTheDocument();

    // Server-side pagination Next -> page 2
    await user.click(screen.getByRole("button", { name: /^Next$/i }));
    await waitFor(() => {
      expect(adminService.listStaffDashboardVisits).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2, page_size: 10 })
      );
    });

    // Server-side filter triggers empty state cleanly
    await user.type(screen.getByLabelText(/Full Name/i), "NoSuchGuest");
    await user.click(screen.getByRole("button", { name: /Apply Filters/i }));
    expect(await screen.findByText(/No visitor records match your filters/i)).toBeInTheDocument();
  });

  it("hides sensitive PII filters/columns, pending/rejected KPIs, and audit activity for SECURITY_STAFF", async () => {
    adminService.getStaffDashboardSummary.mockResolvedValue({
      role: "SECURITY_STAFF",
      permissions: {
        can_view_audit_activity: false,
        can_view_pending: false,
        can_view_rejected: false,
        can_view_contact_pii: false,
      },
      total_visitors_today: 4,
      pending_approvals: null,
      currently_inside: 2,
      completed_visits: 2,
      rejected_visits: null,
      purpose_summary: [{ purpose_category: "MEETING", count: 4 }],
      recent_activity: [],
    });
    adminService.listStaffDashboardVisits.mockResolvedValue({
      count: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
      has_next: false,
      has_previous: false,
      results: [
        {
          id: "visit-2",
          visitor_id: "vis-2",
          full_name: "Ravi Kumar",
          email: null,
          phone: null,
          organization: "TNEB",
          host_name: "Dr. Sen",
          profile_source: "GUEST_TYPED",
          consent_status: {
            data_processing_consent: true,
            voice_processing_consent: false,
            photo_consent: false,
          },
          purpose: "Metering check",
          purpose_category: "MAINTENANCE",
          status: "APPROVED",
          check_in_time: null,
          check_out_time: null,
          visit_history_count: 1,
        },
      ],
    });

    render(<StaffDashboard />);

    expect(await screen.findByText("Currently Inside")).toBeInTheDocument();
    expect(screen.queryByText("Pending Approvals")).not.toBeInTheDocument();
    expect(screen.queryByText("Rejected Visits")).not.toBeInTheDocument();
    expect(screen.queryByText("Recent Activity")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Phone$/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Email$/i)).not.toBeInTheDocument();
  });
});
