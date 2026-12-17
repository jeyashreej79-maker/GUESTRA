import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as adminService from "../../../services/adminService";
import { ReportsPanel } from "../ReportsPanel";

vi.mock("../../../services/adminService", () => ({
  getReportSummary: vi.fn(),
  getTypedReport: vi.fn(),
  downloadReportCsv: vi.fn(),
  downloadReportPdf: vi.fn(),
}));

const SAMPLE_SUMMARY = {
  total_visits: 3,
  status_counts: {
    PENDING: 1,
    APPROVED: 1,
    CHECKED_IN: 1,
    CHECKED_OUT: 0,
    REJECTED: 0,
  },
  by_category: [{ purpose_category: "MEETING", count: 3 }],
  by_organization: [{ organization: "Anna University", count: 2 }],
  consent_metrics: { total_active_consents: 3, voice_opt_ins: 2, photo_opt_ins: 1 },
  recent_visits: [],
};

describe("GUESTRA ReportsPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders all 7 report types for authorized roles, applies filters, handles empty state, and exports CSV/PDF", async () => {
    const user = userEvent.setup();
    adminService.getReportSummary.mockResolvedValue(SAMPLE_SUMMARY);
    adminService.getTypedReport
      .mockResolvedValueOnce({
        report_type: "daily",
        total_count: 1,
        results: [
          {
            id: "v-1",
            visitor_name: "Meera",
            organization: "Anna University",
            host_name: "Dr. Sen",
            purpose_category: "MEETING",
            status: "APPROVED",
          },
        ],
      })
      .mockResolvedValue({
        report_type: "check_in_out",
        total_count: 0,
        results: [],
      });

    render(<ReportsPanel canViewAuditActivity />);

    expect(await screen.findByRole("button", { name: /Daily Visitor Report/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Monthly Visitor Report/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Check-In \/ Check-Out Report/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Currently Inside Report/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Visit-Purpose Report/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Organization-Wise Report/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Audit Activity Report/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Check-In \/ Check-Out Report/i }));
    await user.type(screen.getByLabelText(/Organization/i), "Anna");
    await user.type(screen.getByLabelText(/^Purpose$/i), "Calibration");

    await waitFor(() => {
      expect(adminService.getTypedReport).toHaveBeenLastCalledWith(
        "check_in_out",
        expect.objectContaining({
          report_type: "check_in_out",
          organization: "Anna",
          purpose: "Calibration",
        })
      );
    });

    expect(await screen.findByText(/No records match the selected report filters/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Export CSV/i }));
    await user.click(screen.getByRole("button", { name: /Export PDF/i }));
    expect(adminService.downloadReportCsv).toHaveBeenCalledWith(
      expect.objectContaining({ report_type: "check_in_out", organization: "Anna" })
    );
    expect(adminService.downloadReportPdf).toHaveBeenCalledWith(
      expect.objectContaining({ report_type: "check_in_out", organization: "Anna" })
    );
  });

  it("hides Audit Activity Report when role lacks audit permissions", async () => {
    adminService.getReportSummary.mockResolvedValue(SAMPLE_SUMMARY);
    adminService.getTypedReport.mockResolvedValue({
      report_type: "daily",
      total_count: 0,
      results: [],
    });

    render(<ReportsPanel canViewAuditActivity={false} />);

    expect(await screen.findByRole("button", { name: /Daily Visitor Report/i })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Audit Activity Report/i })
    ).not.toBeInTheDocument();
  });
});
