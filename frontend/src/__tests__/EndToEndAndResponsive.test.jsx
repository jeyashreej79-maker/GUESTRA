import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GuestKiosk } from "../components/kiosk";
import { CameraCapture, PhotoConsentGuard } from "../components/photo";
import { QRScanner } from "../components/security";
import * as visitorService from "../services/visitorService";

describe("GUESTRA End-to-End Frontend, Mobile/Tablet UI & Fail-Safe Degradation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("completes mobile/tablet guest flow (Steps 1-11) with Tamil/English toggle, Gemini extraction, missing contact prompt, and safe Gemini failure fallback", async () => {
    const user = userEvent.setup();

    // Simulate mobile viewport (375px)
    Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: 375 });
    window.dispatchEvent(new Event("resize"));

    // Fail-safe: Gemini service fails first, then succeeds or manual details continue cleanly
    vi.spyOn(visitorService, "extractVisitorDetails").mockRejectedValueOnce(
      new Error("503 Gemini Unavailable")
    );
    vi.spyOn(visitorService, "registerVisitor").mockResolvedValueOnce({
      visitor: { id: "vis-e2e-1", full_name: "Kavitha Rajan", host_name: "Dr. Anand" },
      visit: { id: "visit-e2e-1", status: "PENDING" },
    });

    render(<GuestKiosk />);

    // 1-2. Welcome screen + Tamil/English language toggle
    expect(screen.getByText(/Welcome to iGrid Laboratory/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "தமிழ்" }));
    expect(screen.getByText(/iGrid ஆய்வகத்திற்கு நல்வரவு/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "English" }));

    await user.click(screen.getByRole("button", { name: /Begin Guest Check-In/i }));

    // 3. Choose registration mode (Manual fallback when mic unavailable)
    await user.click(screen.getByRole("button", { name: /Touch Form/i }));

    // 4-6. Enter details WITHOUT phone/email -> requests missing phone or email
    await user.type(screen.getByLabelText(/Full Name/i), "Kavitha Rajan");
    await user.type(screen.getByLabelText(/Organization/i), "Anna University");
    await user.type(screen.getByLabelText(/Whom are you meeting/i), "Dr. Anand");
    await user.type(screen.getByLabelText(/Purpose of Visit/i), "Microgrid inverter calibration");
    await user.click(screen.getByRole("button", { name: /Review My Details/i }));
    expect(await screen.findByText(/Either phone or email|provide either a phone number or an email/i)).toBeInTheDocument();

    // Supply email -> proceeds smoothly even if Gemini extraction rejects
    await user.type(screen.getByLabelText(/Email Address/i), "kavitha@example.test");
    await user.click(screen.getByRole("button", { name: /Review My Details/i }));

    // 7. Review & Confirm details
    expect(await screen.findByText(/Review & Edit Your Details/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Looks Good — Continue to Consent/i }));

    // 8-11. Consents (Data=True, Voice=False, Photo=False) -> Registration created
    const checkboxes = screen.getAllByRole("checkbox");
    await user.click(checkboxes[0]);
    await user.click(screen.getByRole("button", { name: /Submit Registration/i }));

    await waitFor(() => {
      expect(visitorService.registerVisitor).toHaveBeenCalledWith(
        expect.objectContaining({
          full_name: "Kavitha Rajan",
          email: "kavitha@example.test",
          data_processing_consent: true,
          voice_processing_consent: false,
          photo_consent: false,
        })
      );
    });
    expect(await screen.findByText("vis-e2e-1")).toBeInTheDocument();
  });

  it("fails safely on tablet layout when camera and QR scanner hardware are unavailable", async () => {
    const user = userEvent.setup();

    // Simulate tablet viewport (768px)
    Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: 768 });
    window.dispatchEvent(new Event("resize"));

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: undefined,
    });

    // Camera unavailable -> manual upload fallback & skip option
    render(
      <PhotoConsentGuard photoConsent canCapture>
        {({ onCloseCamera }) => <CameraCapture onUploadPhoto={vi.fn()} onClose={onCloseCamera} />}
      </PhotoConsentGuard>
    );
    await user.click(screen.getByRole("button", { name: /Open Camera for Consented Capture/i }));
    expect(await screen.findByText(/Browser camera access is unavailable/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Manual Photo Upload Fallback/i)).toBeInTheDocument();

    // QR scanner hardware unavailable -> clean notice & manual token input remains usable
    const onScan = vi.fn();
    render(<QRScanner onScanToken={onScan} />);
    await user.click(screen.getByRole("button", { name: /Check Camera Scanner/i }));
    expect(
      await screen.findByText(/Live camera QR detection is not available/i)
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/QR Pass Token/i), "v1.tablet.token.sig");
    await user.click(screen.getByRole("button", { name: /Scan & Validate QR/i }));
    expect(onScan).toHaveBeenCalledWith("v1.tablet.token.sig");
  });
});
