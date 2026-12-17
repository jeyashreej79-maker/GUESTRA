import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as visitorService from "../../../services/visitorService";
import { GuestKiosk } from "../GuestKiosk";

let latestRecognitionInstance = null;

class MockSpeechRecognition {
  constructor() {
    this.lang = "en-IN";
    this.interimResults = false;
    this.continuous = false;
    this.maxAlternatives = 1;
    this.onstart = null;
    this.onresult = null;
    this.onerror = null;
    this.onend = null;
    latestRecognitionInstance = this;
  }

  start() {
    this.onstart?.();
  }

  stop() {
    this.onend?.();
  }

  abort() {
    this.onend?.();
  }

  emitTranscript(transcript, confidence = 0.96) {
    this.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript, confidence } }],
    });
    this.onend?.();
  }
}

describe("GUESTRA Guest Kiosk UI (10 Screens)", () => {
  beforeEach(() => {
    latestRecognitionInstance = null;
    window.SpeechRecognition = MockSpeechRecognition;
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
    delete window.SpeechRecognition;
    delete window.speechSynthesis;
    delete window.SpeechSynthesisUtterance;
  });

  it("walks Welcome -> Mode -> Manual -> Review (showing AI suggestions & edits) -> Consent -> Loading -> Success -> QRPass", async () => {
    const user = userEvent.setup();

    vi.spyOn(visitorService, "extractVisitorDetails").mockResolvedValueOnce({
      full_name: "Ananya Krishnan",
      organization: "Anna University",
      host_name: "Dr. Meera",
      visit_purpose: "Smart grid sensor evaluation with iGrid team",
      phone: "",
      email: "ananya@example.test",
      field_sources: { organization: "GEMINI_EXTRACTED" },
      fallback_used: false,
    });

    let resolveSubmit;
    const submitPromise = new Promise((resolve) => {
      resolveSubmit = resolve;
    });
    vi.spyOn(visitorService, "registerVisitor").mockReturnValueOnce(submitPromise);

    render(<GuestKiosk />);

    // 1. WelcomeScreen checks
    expect(screen.getByText(/Welcome to iGrid Laboratory/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Complete in under 2 minutes/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Your Privacy Comes First/i)).toBeInTheDocument();

    // Language toggle to Tamil and back to English
    await user.click(screen.getByRole("button", { name: "தமிழ்" }));
    expect(screen.getByText(/iGrid ஆய்வகத்திற்கு நல்வரவு/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "English" }));

    await user.click(screen.getByRole("button", { name: /Begin Guest Check-In/i }));

    // 2. RegistrationModeScreen
    expect(screen.getByText(/How would you like to register\?/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Touch Form/i }));

    // 4. ManualRegistrationScreen
    expect(screen.getByText(/Visitor Registration Form/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Full Name/i), "Ananya Krishnan");
    await user.type(screen.getByLabelText(/Whom are you meeting/i), "Dr. Meera");
    await user.type(screen.getByLabelText(/Email Address/i), "ananya@example.test");
    await user.type(
      screen.getByLabelText(/Purpose of Visit/i),
      "Smart grid sensor evaluation with iGrid team"
    );
    await user.click(screen.getByRole("button", { name: /Review My Details/i }));

    // 5. DetailsReviewScreen shows AI suggestion transparently and allows editing
    expect(await screen.findByText(/Review & Edit Your Details/i)).toBeInTheDocument();
    expect(screen.getByText(/AI Suggested/i)).toBeInTheDocument();
    const orgInput = screen.getByLabelText(/Organization/i);
    expect(orgInput).toHaveValue("Anna University");
    await user.clear(orgInput);
    await user.type(orgInput, "CEG Anna University");

    await user.click(screen.getByRole("button", { name: /Looks Good — Continue to Consent/i }));

    // 6. ConsentScreen
    expect(screen.getByText(/Privacy & Consent Preferences/i)).toBeInTheDocument();
    const checkboxes = screen.getAllByRole("checkbox");
    await user.click(checkboxes[0]); // required data processing consent
    await user.click(checkboxes[2]); // optional photo consent
    await user.click(screen.getByRole("button", { name: /Submit Registration/i }));

    // 7. SubmissionLoadingScreen
    expect(await screen.findByText(/Completing Your Registration/i)).toBeInTheDocument();

    resolveSubmit({
      visitor: {
        id: "vis-ref-9001",
        full_name: "Ananya Krishnan",
        host_name: "Dr. Meera",
      },
      visit: {
        id: "visit-ref-9001",
        status: "PENDING",
      },
      qr_pass: null,
    });

    // 8. RegistrationSuccessScreen
    expect(await screen.findByText(/You're All Set — Registration Submitted/i)).toBeInTheDocument();
    expect(screen.getByText("vis-ref-9001")).toBeInTheDocument();
    expect(screen.getByText(/PENDING/i)).toBeInTheDocument();
    expect(screen.getByText(/Check-In Instructions/i)).toBeInTheDocument();
    expect(screen.getByText(/reception@igridlab\.example/i)).toBeInTheDocument();

    // 9. QRPassScreen
    await user.click(screen.getByRole("button", { name: /View QR Pass & Check-In Guide/i }));
    expect(screen.getByText(/Your iGrid Lab QR Pass/i)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Visitor QR Pass Graphic/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Done & Return to Welcome/i }));
    expect(screen.getByText(/Welcome to iGrid Laboratory/i)).toBeInTheDocument();
  });

  it("supports VoiceRegistrationScreen into DetailsReviewScreen and hides raw API errors on ErrorScreen", async () => {
    const user = userEvent.setup();
    vi.spyOn(visitorService, "extractVisitorDetails").mockResolvedValue({ fallback_used: true });
    vi.spyOn(visitorService, "registerVisitor")
      .mockRejectedValueOnce(new Error("ECONNREFUSED 127.0.0.1:8000 PostgreSQL fatal"))
      .mockResolvedValueOnce({
        visitor: { id: "vis-voice-22", full_name: "Vikram Das", host_name: "Dr. Rao" },
        visit: { id: "visit-voice-22", status: "PENDING" },
      });

    render(<GuestKiosk />);
    await user.click(screen.getByRole("button", { name: /Begin Guest Check-In/i }));
    await user.click(screen.getByRole("button", { name: /Voice Assistant/i }));

    // 3. VoiceRegistrationScreen: complete voice questions
    expect(screen.getByText(/Guided Voice Registration/i)).toBeInTheDocument();

    const speakAnswer = async (text) => {
      await user.click(screen.getByRole("button", { name: /Tap to Speak/i }));
      await act(async () => {
        latestRecognitionInstance.emitTranscript(text);
      });
    };

    await speakAnswer("Vikram Das");
    await speakAnswer("Grid Research");
    await speakAnswer("Dr. Rao");
    await speakAnswer("Oscilloscope calibration");
    await speakAnswer("+91 98765 00011");
    await speakAnswer("vikram@example.test");

    // Reached DetailsReviewScreen after voice collection
    expect(await screen.findByText(/Review & Edit Your Details/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Looks Good — Continue to Consent/i }));

    // ConsentScreen with required data + voice consents
    const checkboxes = screen.getAllByRole("checkbox");
    await user.click(checkboxes[0]);
    await user.click(checkboxes[1]);
    await user.click(screen.getByRole("button", { name: /Submit Registration/i }));

    // 10. ErrorScreen must never expose raw technical error strings
    expect(await screen.findByText(/We Couldn't Complete Check-In Right Now/i)).toBeInTheDocument();
    expect(screen.queryByText(/ECONNREFUSED/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/PostgreSQL/i)).not.toBeInTheDocument();

    // Retry succeeds
    await user.click(screen.getByRole("button", { name: /Try Again/i }));
    await waitFor(() => {
      expect(screen.getByText(/You're All Set — Registration Submitted/i)).toBeInTheDocument();
    });
    expect(screen.getByText("vis-voice-22")).toBeInTheDocument();
  });
});
