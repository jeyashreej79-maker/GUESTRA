import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../../App";
import * as visitorService from "../../../services/visitorService";
import { evaluateForegroundPresence } from "../../../utils/personPresence";
import { AutoCameraKiosk } from "../AutoCameraKiosk";

function mockCamera({ trackEndedRef = null } = {}) {
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn().mockResolvedValue({
        getTracks: () => [
          {
            stop: vi.fn(),
            addEventListener: (_evt, cb) => {
              if (trackEndedRef) trackEndedRef.current = cb;
            },
            removeEventListener: vi.fn(),
          },
        ],
      }),
    },
  });
}

function mockCanvasToBlob() {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
    getImageData: vi.fn(),
  });
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb) =>
    cb(new Blob(["jpeg-bytes"], { type: "image/jpeg" }))
  );
}

describe("GUESTRA Fully Automatic Smart Camera Reception", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, "", "/");
    vi.spyOn(visitorService, "getPersonDetectorStatus").mockResolvedValue({
      ready: true,
      cv2_available: true,
      cv2_version: "4.14.0",
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete window.BarcodeDetector;
  });

  it("TEST A & B: opens cleanly in READY state with camera auto-started, no manual capture button, and ignores global exposure shifts on empty frame", async () => {
    mockCamera();

    // Empty frame shifted globally in brightness (auto-exposure) must NOT report personDetected
    const baseline = new Uint8Array(96 * 72).fill(40);
    const brightEmpty = new Uint8Array(96 * 72).fill(150);
    const emptyRes = evaluateForegroundPresence(brightEmpty, baseline, 96, 72);
    expect(emptyRes.personDetected).toBe(false);

    // Distinct centered subject must report personDetected=true
    const withPerson = new Uint8Array(96 * 72).fill(150);
    for (let y = 12; y < 60; y += 1) {
      for (let x = 30; x < 66; x += 1) {
        withPerson[y * 96 + x] = 40;
      }
    }
    const personRes = evaluateForegroundPresence(withPerson, baseline, 96, 72);
    expect(personRes.personDetected).toBe(true);

    render(<App />);

    expect(await screen.findByText("GUESTRA Smart Camera Reception")).toBeInTheDocument();
    expect(await screen.findByText("Camera active")).toBeInTheDocument();
    expect(screen.getByText("Consent Not Granted")).toBeInTheDocument();
    expect(screen.getByTestId("person-detection-status")).toHaveTextContent("READY");
    expect(screen.getByTestId("ai-processing-status")).toHaveTextContent("READY");
    expect(screen.queryByRole("button", { name: /Capture Photo/i })).not.toBeInTheDocument();
  });

  it("blocks capture completely when consent is not granted even if person enters frame", async () => {
    mockCamera();
    mockCanvasToBlob();
    const processSpy = vi.spyOn(visitorService, "processVisitorCapture");
    const detector = {
      resetBaseline: vi.fn(),
      detect: vi.fn().mockResolvedValue({ personDetected: true, personCount: 1, multiplePeople: false }),
    };

    render(
      <AutoCameraKiosk
        presenceDetector={detector}
        pollIntervalMs={25}
        confirmationDurationMs={40}
      />
    );

    expect(await screen.findByText("Camera active")).toBeInTheDocument();
    expect(await screen.findByText("Person detected — Waiting for consent")).toBeInTheDocument();

    await new Promise((r) => setTimeout(r, 100));
    expect(processSpy).not.toHaveBeenCalled();
  });

  it("TEST C-H: confirms consented person, captures automatically, displays SUCCESS then NOT FOUND, and resets cleanly to READY after visitor exits", async () => {
    const user = userEvent.setup();
    mockCamera();
    mockCanvasToBlob();

    let currentPresence = { personDetected: false, personCount: 0, multiplePeople: false };
    const detector = {
      resetBaseline: vi.fn(),
      detect: vi.fn(async () => currentPresence),
    };

    const processSpy = vi
      .spyOn(visitorService, "processVisitorCapture")
      .mockResolvedValueOnce({
        status: "SUCCESS",
        visitor_found: true,
        visitor_id: "vis-auto-77",
        visitor_name: "Priya Natarajan",
        organization: "Anna University",
        visit_purpose: "Grid telemetry collaboration",
        registration_status: "ACTIVE",
        approval_status: "APPROVED",
        expected_host: "Dr. Meera",
        verification_source: "QR_CODE",
        processing_status: "COMPLETED",
        processing_time_ms: 420,
        ai_summary: "Verified via QR pass against authorized visitor records.",
      })
      .mockResolvedValueOnce({
        status: "NOT_FOUND",
        visitor_found: false,
        visitor_id: null,
        visitor_name: null,
        organization: null,
        visit_purpose: null,
        registration_status: null,
        approval_status: null,
        expected_host: null,
        verification_source: null,
        processing_status: "COMPLETED",
        processing_time_ms: 350,
        ai_summary: "No matching visitor record was found.",
      });

    render(
      <AutoCameraKiosk
        presenceDetector={detector}
        pollIntervalMs={25}
        confirmationDurationMs={50}
        exitConfirmationDurationMs={60}
        cooldownMs={60}
        resultDisplayDurationMs={120}
      />
    );

    expect(await screen.findByText("Camera active")).toBeInTheDocument();
    expect(screen.getByTestId("person-detection-status")).toHaveTextContent("READY");

    // Empty frame + consent granted must STILL stay READY and not capture
    await user.click(screen.getByRole("checkbox"));
    expect(screen.getByText("Consent Granted")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 80));
    expect(processSpy).not.toHaveBeenCalled();

    // Visitor enters frame -> automatically confirms & captures
    currentPresence = { personDetected: true, personCount: 1, multiplePeople: false };
    await waitFor(() => expect(processSpy).toHaveBeenCalledTimes(1));

    expect(await screen.findByText("SUCCESS")).toBeInTheDocument();
    expect(screen.getByText("Priya Natarajan")).toBeInTheDocument();
    expect(screen.getByText("vis-auto-77")).toBeInTheDocument();

    // Wait past display timeout while visitor still in frame -> does NOT capture same visitor repeatedly
    await new Promise((r) => setTimeout(r, 150));
    expect(processSpy).toHaveBeenCalledTimes(1);

    // Visitor exits frame -> transitions cleanly back to READY
    currentPresence = { personDetected: false, personCount: 0, multiplePeople: false };
    await waitFor(() =>
      expect(screen.getByTestId("person-detection-status")).toHaveTextContent("READY")
    );

    // Next visitor enters -> captures automatically & shows NOT FOUND
    currentPresence = { personDetected: true, personCount: 1, multiplePeople: false };
    await waitFor(() => expect(processSpy).toHaveBeenCalledTimes(2));

    expect(await screen.findByText("NOT FOUND")).toBeInTheDocument();
    expect(screen.getByText("No matching visitor record was found.")).toBeInTheDocument();
    expect(screen.queryByText("Priya Natarajan")).not.toBeInTheDocument();
  });

  it("verifies presence via backend OpenCV endpoint when enabled and handles camera disconnect & timeout", async () => {
    const trackEndedRef = { current: null };
    mockCamera({ trackEndedRef });
    mockCanvasToBlob();

    const detector = {
      resetBaseline: vi.fn(),
      detect: vi.fn().mockResolvedValue({ personDetected: false, personCount: 0, multiplePeople: false }),
    };

    const backendPresenceSpy = vi
      .spyOn(visitorService, "detectPersonPresence")
      .mockResolvedValueOnce({ person_detected: false, person_count: 0, multiple_people: false })
      .mockResolvedValueOnce({ person_detected: true, person_count: 1, multiple_people: false })
      .mockResolvedValue({ person_detected: true, person_count: 1, multiple_people: false });

    const processSpy = vi
      .spyOn(visitorService, "processVisitorCapture")
      .mockRejectedValueOnce(Object.assign(new Error("timeout"), { code: "ECONNABORTED" }));

    const user = userEvent.setup();
    render(
      <AutoCameraKiosk
        presenceDetector={detector}
        verifyPresenceWithBackend={true}
        backendPresenceIntervalMs={20}
        pollIntervalMs={25}
        confirmationDurationMs={40}
        exitConfirmationDurationMs={50}
        cooldownMs={50}
        resultDisplayDurationMs={5000}
      />
    );

    expect(await screen.findByText("Camera active")).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox"));

    await waitFor(() => expect(backendPresenceSpy).toHaveBeenCalled());
    await waitFor(() => expect(processSpy).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByRole("heading", { name: "PROCESSING TIMEOUT" })
    ).toBeInTheDocument();

    act(() => {
      trackEndedRef.current?.();
    });
    expect(await screen.findByText("Camera disconnected")).toBeInTheDocument();
  });

  it("unlocks PROCESSING_FAILED cleanly back to READY instead of staying permanently stuck on waiting_exit", async () => {
    const user = userEvent.setup();
    mockCamera();
    mockCanvasToBlob();

    const detector = {
      resetBaseline: vi.fn(),
      detect: vi.fn().mockResolvedValue({ personDetected: true, personCount: 1, multiplePeople: false }),
    };

    const processSpy = vi
      .spyOn(visitorService, "processVisitorCapture")
      .mockRejectedValueOnce(new Error("Network failure"))
      .mockResolvedValueOnce({
        status: "NOT_FOUND",
        visitor_found: false,
        visitor_id: null,
        visitor_name: null,
        organization: null,
        visit_purpose: null,
        registration_status: null,
        approval_status: null,
        expected_host: null,
        verification_source: null,
        processing_status: "COMPLETED",
        processing_time_ms: 210,
        ai_summary: "No matching visitor record was found.",
      });

    render(
      <AutoCameraKiosk
        presenceDetector={detector}
        pollIntervalMs={20}
        confirmationDurationMs={30}
        exitConfirmationDurationMs={40}
        cooldownMs={30}
        resultDisplayDurationMs={80}
      />
    );

    expect(await screen.findByText("Camera active")).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox"));

    expect(
      await screen.findByRole("heading", { name: "PROCESSING FAILED" })
    ).toBeInTheDocument();

    // After error clears, it recovers cleanly and retries automatically without getting stuck
    await waitFor(() => expect(processSpy).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("NOT FOUND")).toBeInTheDocument();
  });

  it("renders compact top navigation bar on root landing page and handles camera permission denial gracefully", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi
          .fn()
          .mockRejectedValue(Object.assign(new Error("Permission denied"), { name: "NotAllowedError" })),
      },
    });

    window.history.pushState({}, "", "/");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "GUESTRA Smart Camera Reception" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Smart Camera" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Guest Registration" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Visitor History" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Staff Login" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Admin Dashboard" })).not.toBeInTheDocument();

    expect(await screen.findByText("Camera permission was denied.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry Camera/i })).toBeInTheDocument();
  });
});
