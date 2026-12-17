import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as adminService from "../../../services/adminService";
import { SecurityGateWorkflow } from "../SecurityGateWorkflow";

vi.mock("../../../services/adminService", () => ({
  listQrPasses: vi.fn(),
  listVisits: vi.fn(),
  scanSecurityQr: vi.fn(),
  securityCheckIn: vi.fn(),
  securityCheckOut: vi.fn(),
  generateQrPass: vi.fn(),
  downloadQrPassPdf: vi.fn(),
}));

const SAMPLE_PASS = {
  id: "qr-pass-1",
  visitor: "vis-1",
  visitor_name: "Suresh Balan",
  host_name: "Dr. Kumar",
  visit: "visit-1",
  visit_status: "APPROVED",
  visit_purpose: "Substation telemetry review",
  issued_at: "2026-12-11T09:00:00Z",
  expires_at: "2026-12-11T21:00:00Z",
  is_used: false,
  is_expired: false,
  token_preview: "...sig123",
};

describe("GUESTRA Security QR Gate Workflow (5 Components)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("scans QR -> shows ScanResult -> CheckInConfirmation -> CheckOutConfirmation and supports QRPassDisplay generate/download", async () => {
    const user = userEvent.setup();
    adminService.listQrPasses.mockResolvedValue([SAMPLE_PASS]);
    adminService.listVisits.mockResolvedValue({ count: 0, results: [] });
    adminService.scanSecurityQr.mockResolvedValue({
      valid: true,
      reason: "ok",
      detail: "QR pass verified.",
      visit_id: "visit-1",
      visit_status: "APPROVED",
      qr_pass: SAMPLE_PASS,
    });
    adminService.securityCheckIn.mockResolvedValue({
      detail: "Visitor checked in successfully.",
      visit_id: "visit-1",
      visit_status: "CHECKED_IN",
      check_in_time: "2026-12-11T10:00:00Z",
      visitor_name: "Suresh Balan",
      host_name: "Dr. Kumar",
      qr_pass: { ...SAMPLE_PASS, is_used: true, visit_status: "CHECKED_IN" },
    });
    adminService.securityCheckOut.mockResolvedValue({
      detail: "Visitor checked out successfully.",
      visit_id: "visit-1",
      visit_status: "CHECKED_OUT",
      check_out_time: "2026-12-11T11:30:00Z",
      visitor_name: "Suresh Balan",
      host_name: "Dr. Kumar",
    });
    adminService.generateQrPass.mockResolvedValue({
      ...SAMPLE_PASS,
      secure_token: "v1.newpass.nonce.sig",
    });

    render(<SecurityGateWorkflow canGenerateAndDownload />);

    // QRPassDisplay generate & download actions
    expect(await screen.findByRole("img", { name: /QR Pass Matrix/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Download PDF Pass/i }));
    expect(adminService.downloadQrPassPdf).toHaveBeenCalledWith("visit-1");

    await user.click(screen.getByRole("button", { name: /Generate QR Pass/i }));
    expect(await screen.findByText("v1.newpass.nonce.sig")).toBeInTheDocument();

    // QRScanner -> ScanResult
    await user.type(screen.getByLabelText(/QR Pass Token/i), "v1.newpass.nonce.sig");
    await user.click(screen.getByRole("button", { name: /Scan & Validate QR/i }));

    expect(await screen.findByText(/Valid Visitor QR Pass/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Proceed to Check-In Confirmation/i }));

    // CheckInConfirmation
    expect(screen.getByText(/Transition:/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Confirm Check-In/i }));
    await waitFor(() => {
      expect(adminService.securityCheckIn).toHaveBeenCalledWith({
        token: "v1.newpass.nonce.sig",
        visitId: "visit-1",
      });
    });
    expect(await screen.findByText(/Visitor Checked In/i)).toBeInTheDocument();

    // CheckOutConfirmation
    await user.click(screen.getByRole("button", { name: /Open Check-Out Confirmation/i }));
    await user.type(screen.getByLabelText(/Badge Return \/ Gate Notes/i), "Badge returned");
    await user.click(screen.getByRole("button", { name: /Confirm Check-Out/i }));
    await waitFor(() => {
      expect(adminService.securityCheckOut).toHaveBeenCalledWith({
        visitId: "visit-1",
        followUpNotes: "Badge returned",
      });
    });
    expect(await screen.findByText(/Visitor Checked Out/i)).toBeInTheDocument();
  });

  it("displays rejected ScanResult when backend rejects expired or tampered token", async () => {
    const user = userEvent.setup();
    adminService.listQrPasses.mockResolvedValue([]);
    adminService.listVisits.mockResolvedValue({ count: 0, results: [] });
    adminService.scanSecurityQr.mockRejectedValue({
      response: {
        data: {
          valid: false,
          reason: "invalid_signature",
          detail: "QR pass signature check failed (tampered token).",
          qr_pass: null,
        },
      },
    });

    render(<SecurityGateWorkflow />);

    await user.type(screen.getByLabelText(/QR Pass Token/i), "v1.tampered.token.sig");
    await user.click(screen.getByRole("button", { name: /Scan & Validate QR/i }));

    expect(await screen.findByText(/QR Pass Rejected/i)).toBeInTheDocument();
    expect(screen.getByText(/invalid_signature/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Proceed to Check-In Confirmation/i })
    ).not.toBeInTheDocument();
  });
});
