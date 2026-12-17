import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as privacyService from "../../../services/privacyService";
import * as visitorService from "../../../services/visitorService";
import { CameraOnboardingFlow } from "../CameraOnboardingFlow";

describe("GUESTRA Consent-Based Camera Onboarding Flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.speechSynthesis = {
      speak: vi.fn((u) => u?.onend?.()),
      cancel: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      getVoices: vi.fn(() => []),
    };
    window.SpeechSynthesisUtterance = function MockUtterance(text) {
      this.text = text;
      this.lang = "en-IN";
      this.rate = 1;
      this.onstart = null;
      this.onend = null;
      this.onerror = null;
    };
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete window.speechSynthesis;
    delete window.SpeechSynthesisUtterance;
  });

  it("shows Permission denied and CameraFallbackPanel when camera permission is denied", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi
          .fn()
          .mockRejectedValue(Object.assign(new Error("Permission denied"), { name: "NotAllowedError" })),
      },
    });

    render(<CameraOnboardingFlow language="en" />);

    expect(await screen.findByText("Permission denied")).toBeInTheDocument();
    expect(screen.getByText(/Camera Unavailable — Manual Fallback/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Capture Photo" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /Continue with Manual Details Form/i }));
    expect(screen.getByText(/Manual Visitor Details Fallback/i)).toBeInTheDocument();
  });

  it("requires explicit consent, analyzes single capture, masks ID in voice captions, and saves only after guest confirmation", async () => {
    const user = userEvent.setup();
    const stopTrack = vi.fn();
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrack }],
        }),
      },
    });

    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    });
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb) =>
      cb(new Blob(["jpeg-bytes"], { type: "image/jpeg" }))
    );

    vi.spyOn(privacyService, "recordPhotoConsent").mockResolvedValueOnce({
      photo_processing_consent: true,
    });
    vi.spyOn(visitorService, "analyzeVisitorImage").mockResolvedValueOnce({
      face_detected: true,
      image_quality: "good",
      document_detected: true,
      extracted_text: {
        full_name: "Arjun Nair",
        organization: "IGCAR",
        id_number: "BADGE9988",
      },
      organization: "IGCAR",
      visit_purpose: null,
      missing_fields: ["host_name", "visit_purpose", "phone_or_email"],
      warnings: ["A face image cannot be used to identify a person"],
      needs_guest_confirmation: true,
      fallback_used: false,
      temporary_image_deleted: true,
    });
    const onComplete = vi.fn();
    vi.spyOn(visitorService, "confirmImageDetails").mockResolvedValueOnce({
      visitor: { id: "vis-cam-1", full_name: "Arjun Nair" },
      visit: { id: "visit-cam-1", status: "PENDING" },
    });

    render(<CameraOnboardingFlow language="en" onRegistrationComplete={onComplete} />);

    expect(await screen.findByText("Camera active")).toBeInTheDocument();
    const captureBtn = screen.getByRole("button", { name: "Capture Photo" });
    expect(captureBtn).toBeDisabled();

    // Grant photo processing + document OCR consent (unchecked by default)
    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes[0]).not.toBeChecked();
    await user.click(checkboxes[0]);
    await user.click(checkboxes[1]);
    expect(captureBtn).toBeEnabled();

    await user.click(captureBtn);

    expect(await screen.findByText(/Gemini Image Assessment/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/A face image cannot be used to identify a person/i).length
    ).toBeGreaterThanOrEqual(2);

    // Voice summary masks sensitive ID by default in captions and TTS
    expect(screen.getAllByText(/\*\*\*\*\*9988/).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText("BADGE9988")).not.toBeInTheDocument();

    // Guest explicitly unmasks ID if desired
    await user.click(screen.getByRole("button", { name: /Read ID Unmasked/i }));
    expect(screen.getByText(/BADGE9988/)).toBeInTheDocument();

    // Fill missing fields and confirm
    await user.type(screen.getByLabelText(/Whom are you meeting/i), "Dr. Meera");
    await user.type(screen.getByLabelText(/Purpose of Visit/i), "Lab calibration");
    await user.type(screen.getByLabelText(/Email Address/i), "arjun@example.test");

    const confirmBoxes = screen.getAllByRole("checkbox");
    await user.click(confirmBoxes[0]);
    await user.click(confirmBoxes[1]);
    await user.click(screen.getByRole("button", { name: /Confirm & Complete Check-In/i }));

    await waitFor(() => {
      expect(visitorService.confirmImageDetails).toHaveBeenCalledWith(
        expect.objectContaining({
          full_name: "Arjun Nair",
          organization: "IGCAR",
          host_name: "Dr. Meera",
          purpose: "Lab calibration",
          email: "arjun@example.test",
          guest_confirmed: true,
          data_processing_consent: true,
        })
      );
      expect(onComplete).toHaveBeenCalled();
    });
  });

  it("handles Gemini failure with manual fallback and deletes temporary image on retake", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }),
      },
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    });
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb) =>
      cb(new Blob(["jpeg-bytes"], { type: "image/jpeg" }))
    );

    vi.spyOn(privacyService, "recordPhotoConsent").mockResolvedValue({});
    vi.spyOn(visitorService, "analyzeVisitorImage").mockResolvedValueOnce({
      face_detected: false,
      image_quality: "fair",
      document_detected: false,
      extracted_text: {},
      organization: null,
      visit_purpose: null,
      missing_fields: ["full_name", "host_name", "visit_purpose", "phone_or_email"],
      warnings: ["A face image cannot be used to identify a person"],
      needs_guest_confirmation: true,
      fallback_used: true,
      temporary_image_id: "temp-uuid-123",
      temporary_image_token: "signed-tok",
    });
    vi.spyOn(visitorService, "deleteTemporaryImage").mockResolvedValueOnce({
      temporary_image_deleted: true,
    });

    render(<CameraOnboardingFlow language="ta" />);

    expect(await screen.findByText("Camera active")).toBeInTheDocument();
    const checkboxes = screen.getAllByRole("checkbox");
    await user.click(checkboxes[0]);
    await user.click(screen.getByRole("button", { name: "Capture Photo" }));

    expect(await screen.findByText(/Gemini தற்போது கிடைக்கவில்லை/i)).toBeInTheDocument();
    expect(screen.getByText(/தமிழ் \(ta-IN\)/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /தற்காலிகப் படத்தை நீக்கு/i }));
    await waitFor(() => {
      expect(visitorService.deleteTemporaryImage).toHaveBeenCalledWith(
        "temp-uuid-123",
        "signed-tok"
      );
    });
  });
});
