import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as privacyService from "../../services/privacyService";
import { PrivacyPortalPage } from "../PrivacyPortalPage";

vi.mock("../../services/privacyService", () => ({
  createConsent: vi.fn(),
  getConsentHistory: vi.fn(),
  withdrawConsent: vi.fn(),
  createDataRequest: vi.fn(),
  listDataRequests: vi.fn(),
  resolveDataRequest: vi.fn(),
}));

function renderPrivacy(initialPath = "/privacy") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/privacy" element={<PrivacyPortalPage />} />
      </Routes>
    </MemoryRouter>
  );
}

const SAMPLE_RECORD = {
  visitor_id: "11111111-1111-1111-1111-111111111111",
  visitor_status: "ACTIVE",
  data_processing_consent: true,
  voice_processing_consent: true,
  photo_consent: true,
  history: [
    {
      id: "consent-1",
      visitor_id: "11111111-1111-1111-1111-111111111111",
      data_processing_consent: true,
      voice_processing_consent: true,
      photo_consent: true,
      consent_text_version: "v1.0-en",
      consent_timestamp: "2026-12-11T09:00:00Z",
      withdrawn_at: null,
      is_active: true,
    },
  ],
  data_requests: [],
};

describe("GUESTRA Privacy & Consent Center", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("loads consent history, keeps all checkboxes unchecked by default, and handles consent save, withdrawal, and data requests", async () => {
    const user = userEvent.setup();
    privacyService.getConsentHistory.mockResolvedValue(SAMPLE_RECORD);
    privacyService.createConsent.mockResolvedValue({
      ...SAMPLE_RECORD.history[0],
      id: "consent-2",
    });
    privacyService.withdrawConsent.mockResolvedValue({
      visitor_id: SAMPLE_RECORD.visitor_id,
      visitor_status: "ACTIVE",
      withdrawn_types: ["photo"],
    });
    privacyService.createDataRequest.mockResolvedValue({
      id: "req-1",
      request_type: "DELETION",
      status: "PENDING",
      reason: "Delete my data",
    });

    renderPrivacy("/privacy");

    await user.type(
      screen.getByLabelText(/Visitor Reference Number/i),
      "11111111-1111-1111-1111-111111111111"
    );
    await user.click(screen.getByRole("button", { name: /Load Consent Record/i }));

    expect(await screen.findByText("v1.0-en")).toBeInTheDocument();

    // Every checkbox starts unchecked (never preselected)
    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes).toHaveLength(6);
    checkboxes.forEach((cb) => expect(cb).not.toBeChecked());

    // Attempting to save without required data-processing consent is blocked
    await user.click(screen.getByRole("button", { name: /Save Explicit Consent/i }));
    expect(privacyService.createConsent).not.toHaveBeenCalled();

    // Select required data consent + optional voice consent and save
    await user.click(checkboxes[0]);
    await user.click(checkboxes[1]);
    await user.click(screen.getByRole("button", { name: /Save Explicit Consent/i }));
    await waitFor(() => {
      expect(privacyService.createConsent).toHaveBeenCalledWith(
        expect.objectContaining({
          visitorId: "11111111-1111-1111-1111-111111111111",
          dataProcessingConsent: true,
          voiceProcessingConsent: true,
          photoConsent: false,
        })
      );
    });

    // Withdraw photo consent separately
    await user.click(checkboxes[5]);
    await user.type(screen.getByLabelText(/Reason \(optional\)/i), "No photo please");
    await user.click(screen.getByRole("button", { name: /Withdraw Selected Consent/i }));
    await waitFor(() => {
      expect(privacyService.withdrawConsent).toHaveBeenCalledWith(
        "11111111-1111-1111-1111-111111111111",
        expect.objectContaining({
          consentTypes: ["photo"],
          reason: "No photo please",
        })
      );
    });

    // Submit a data deletion request
    await user.selectOptions(screen.getByLabelText(/Request Type/i), "DELETION");
    await user.type(
      screen.getByLabelText(/Details \/ Correction or Deletion Reason/i),
      "Please erase my record"
    );
    await user.click(screen.getByRole("button", { name: /Submit Data Request/i }));
    await waitFor(() => {
      expect(privacyService.createDataRequest).toHaveBeenCalledWith({
        visitorId: "11111111-1111-1111-1111-111111111111",
        requestType: "DELETION",
        reason: "Please erase my record",
      });
    });
  });
});
