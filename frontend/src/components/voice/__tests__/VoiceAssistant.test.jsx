import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as visitorService from "../../../services/visitorService";
import { VoiceAssistant } from "../VoiceAssistant";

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

  emitTranscript(transcript, confidence = 0.95) {
    this.onresult?.({
      resultIndex: 0,
      results: [
        {
          isFinal: true,
          0: { transcript, confidence },
        },
      ],
    });
  }

  emitError(error) {
    this.onerror?.({ error });
  }
}

class MockSpeechSynthesisUtterance {
  constructor(text) {
    this.text = text;
    this.lang = "en-IN";
    this.voice = null;
    this.onstart = null;
    this.onend = null;
    this.onerror = null;
  }
}

describe("GUESTRA VoiceAssistant", () => {
  let speakMock;
  let cancelMock;
  let pauseMock;
  let resumeMock;

  beforeEach(() => {
    latestRecognitionInstance = null;
    speakMock = vi.fn((utterance) => utterance.onstart?.());
    cancelMock = vi.fn();
    pauseMock = vi.fn();
    resumeMock = vi.fn();

    window.SpeechRecognition = MockSpeechRecognition;
    window.webkitSpeechRecognition = MockSpeechRecognition;
    window.SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;
    window.speechSynthesis = {
      speaking: false,
      paused: false,
      speak: speakMock,
      cancel: cancelMock,
      pause: pauseMock,
      resume: resumeMock,
      getVoices: () => [
        { lang: "en-IN", name: "English India" },
        { lang: "ta-IN", name: "Tamil India" },
      ],
    };

    vi.spyOn(visitorService, "extractVisitorDetails").mockResolvedValue({
      fallback_used: true,
    });
    vi.spyOn(visitorService, "registerVisitor").mockResolvedValue({
      visitor: { id: "vis-1", full_name: "Anitha Raj" },
      visit: { id: "visit-101", status: "PENDING" },
      consent: { id: "con-1" },
      duplicate_detected: false,
      possible_duplicates: [],
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete window.SpeechRecognition;
    delete window.webkitSpeechRecognition;
    delete window.SpeechSynthesisUtterance;
    delete window.speechSynthesis;
  });

  it("supports English and Tamil language switching and updates captions & speech locale", async () => {
    const user = userEvent.setup();
    render(<VoiceAssistant />);

    expect(screen.getByText(/Welcome to iGrid Laboratory!/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "தமிழ்" }));
    expect(screen.getByText(/iGrid ஆய்வகத்திற்கு நல்வரவு!/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "குரல் உதவியாளரைத் தொடங்கு" }));
    expect(screen.getByText(/உங்கள் முழுப் பெயரைக் கூறவும்/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "பேச அழுத்தவும்" }));
    expect(latestRecognitionInstance.lang).toBe("ta-IN");
  });

  it("walks through all 13 voice/text steps, requires confirmation & consents, and submits without raw audio", async () => {
    const user = userEvent.setup();
    render(<VoiceAssistant />);

    // 1. Welcome -> Start Voice Assistant
    await user.click(screen.getByRole("button", { name: "Start Voice Assistant" }));

    // 2. Full name via SpeechRecognition
    await user.click(screen.getByRole("button", { name: "Tap to Speak" }));
    await act(async () => {
      latestRecognitionInstance.emitTranscript("Anitha Raj", 0.96);
    });

    // 3. Organization
    expect(screen.getByText(/Which organization/i)).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText(/Or type your answer/i), "PowerGrid Lab");
    await user.click(screen.getByRole("button", { name: "Submit Answer" }));

    // 4. Host name
    expect(screen.getByText(/Whom are you meeting/i)).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText(/Or type your answer/i), "Dr. Meera");
    await user.click(screen.getByRole("button", { name: "Submit Answer" }));

    // 5. Visit purpose
    expect(screen.getByText(/purpose of your visit/i)).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText(/Or type your answer/i), "Relay calibration");
    await user.click(screen.getByRole("button", { name: "Submit Answer" }));

    // 6. Phone number
    expect(screen.getByText(/phone number/i)).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText(/Or type your answer/i), "+91 9876543210");
    await user.click(screen.getByRole("button", { name: "Submit Answer" }));

    // 7. Skip optional email since phone is provided
    expect(screen.getByText(/email address/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Skip" }));

    // 8 & 9. Confirmation Panel shows extracted details and requires confirmation
    expect(screen.getByText(/Review & Confirm Your Details/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue("Anitha Raj")).toBeInTheDocument();
    expect(screen.getByDisplayValue("PowerGrid Lab")).toBeInTheDocument();
    expect(visitorService.registerVisitor).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Confirm Details & Continue" }));

    // 10. Data-processing consent (declining blocks progress)
    expect(screen.getByRole("heading", { name: "Data Consent" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "No, Decline" }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Yes, I Consent" }));

    // 11. Voice-processing consent
    expect(screen.getByRole("heading", { name: "Voice Consent" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Yes, I Consent" }));

    // 12. Photo consent (optional — declining still completes registration!)
    expect(screen.getByRole("heading", { name: "Photo Consent" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "No, Decline" }));

    // 13. Complete
    await waitFor(() => {
      expect(visitorService.registerVisitor).toHaveBeenCalledTimes(1);
    });
    const sentPayload = visitorService.registerVisitor.mock.calls[0][0];
    expect(sentPayload.full_name).toBe("Anitha Raj");
    expect(sentPayload.data_processing_consent).toBe(true);
    expect(sentPayload.voice_processing_consent).toBe(true);
    expect(sentPayload.photo_consent).toBe(false);
    expect(sentPayload).not.toHaveProperty("audio");
    expect(screen.getByText(/Registration Submitted/i)).toBeInTheDocument();
    expect(screen.getByText("visit-101")).toBeInTheDocument();
  });

  it("repeats unclear answers, rejects skipping both phone and email, and never guesses", async () => {
    const user = userEvent.setup();
    render(<VoiceAssistant />);

    await user.click(screen.getByRole("button", { name: "Start Voice Assistant" }));
    await user.click(screen.getByRole("button", { name: "Tap to Speak" }));

    // Low-confidence speech should ask to repeat and remain on full_name step.
    await act(async () => {
      latestRecognitionInstance.emitTranscript("um", 0.3);
    });
    expect(screen.getByText(/could not understand that clearly/i)).toBeInTheDocument();
    expect(screen.getByText(/Step 2 \/ 12/i)).toBeInTheDocument();

    // Provide valid answers up to phone
    await user.type(screen.getByPlaceholderText(/Or type your answer/i), "Karthik");
    await user.click(screen.getByRole("button", { name: "Submit Answer" }));
    await user.click(screen.getByRole("button", { name: "Skip" })); // organization
    await user.type(screen.getByPlaceholderText(/Or type your answer/i), "Dr. Arjun");
    await user.click(screen.getByRole("button", { name: "Submit Answer" }));
    await user.type(screen.getByPlaceholderText(/Or type your answer/i), "Lab tour");
    await user.click(screen.getByRole("button", { name: "Submit Answer" }));

    // Skip phone, then try to skip email -> blocked with contact required notice
    await user.click(screen.getByRole("button", { name: "Skip" }));
    await user.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByText(/provide either a phone number or an email/i)).toBeInTheDocument();
  });

  it("supports pause, replay, back, and restart controls", async () => {
    const user = userEvent.setup();
    render(<VoiceAssistant />);

    await user.click(screen.getByRole("button", { name: "Start Voice Assistant" }));
    await user.type(screen.getByPlaceholderText(/Or type your answer/i), "Suresh");
    await user.click(screen.getByRole("button", { name: "Submit Answer" }));
    expect(screen.getByText(/Step 3 \/ 12/i)).toBeInTheDocument();

    // Pause & Resume
    await user.click(screen.getByRole("button", { name: "Pause" }));
    expect(screen.getByText(/Voice assistant is paused/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Resume" }));

    // Replay speaks caption again
    const callsBeforeReplay = speakMock.mock.calls.length;
    await user.click(screen.getByRole("button", { name: "Replay" }));
    expect(speakMock.mock.calls.length).toBeGreaterThan(callsBeforeReplay);

    // Back goes to step 2
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText(/Step 2 \/ 12/i)).toBeInTheDocument();

    // Restart returns to Welcome (Step 1)
    await user.click(screen.getByRole("button", { name: "Restart" }));
    expect(screen.getByText(/Step 1 \/ 12/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start Voice Assistant" })).toBeInTheDocument();
  });

  it("handles microphone permission denial gracefully and allows manual form fallback", async () => {
    const user = userEvent.setup();
    render(<VoiceAssistant />);

    await user.click(screen.getByRole("button", { name: "Start Voice Assistant" }));
    await user.click(screen.getByRole("button", { name: "Tap to Speak" }));

    await act(async () => {
      latestRecognitionInstance.emitError("not-allowed");
    });

    expect(screen.getByRole("alert")).toHaveTextContent(/Microphone permission was denied/i);
    expect(screen.getByRole("button", { name: "Tap to Speak" })).toBeDisabled();

    // Switch to manual form fallback and validate/submit
    await user.click(screen.getByRole("button", { name: "Switch to Manual Form" }));
    expect(screen.getByText(/Manual Guest Registration Form/i)).toBeInTheDocument();

    // Empty submit shows validation errors
    fireEvent.click(screen.getByRole("button", { name: "Complete Registration" }));
    expect(visitorService.registerVisitor).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Full Name/i), "Meera Krishnan");
    await user.type(screen.getByLabelText(/Whom are you meeting/i), "Dr. Kumar");
    await user.type(screen.getByLabelText(/Email Address/i), "meera@example.test");
    await user.type(screen.getByLabelText(/Purpose of Visit/i), "Safety audit");

    const checkboxes = screen.getAllByRole("checkbox");
    await user.click(checkboxes[0]); // Mandatory data processing consent

    await user.click(screen.getByRole("button", { name: "Complete Registration" }));

    await waitFor(() => {
      expect(visitorService.registerVisitor).toHaveBeenCalledTimes(1);
    });
    expect(visitorService.registerVisitor.mock.calls[0][0]).toMatchObject({
      full_name: "Meera Krishnan",
      email: "meera@example.test",
      profile_source: "GUEST_TYPED",
      data_processing_consent: true,
      voice_processing_consent: false,
      photo_consent: false,
    });
  });
});
