import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as visitorService from "../../../services/visitorService";
import { CheckInConfirmation } from "../../security/CheckInConfirmation";
import { PdfGuestRegistrationPage } from "../PdfGuestRegistrationPage";

describe("GUESTRA AI PDF Upload & Automatic Voice Welcome System", () => {
  beforeEach(() => {
    window.speechSynthesis = {
      speak: vi.fn((u) => {
        u?.onstart?.();
      }),
      cancel: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      getVoices: vi.fn(() => [
        { name: "Google UK English", lang: "en-GB", voiceURI: "en-gb-1" },
        { name: "Google தமிழ்", lang: "ta-IN", voiceURI: "ta-in-1" },
      ]),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    window.SpeechSynthesisUtterance = function MockUtterance(text) {
      this.text = text;
      this.lang = "en-IN";
      this.rate = 1;
      this.voice = null;
      this.onstart = null;
      this.onboundary = null;
      this.onend = null;
      this.onerror = null;
    };
    vi.spyOn(visitorService, "getWelcomeVoices").mockResolvedValue({
      en: [{ id: "en-IN-NeerjaNeural", label: "Neerja (English)", engine: "edge_tts" }],
      ta: [{ id: "ta-IN-PallaviNeural", label: "Pallavi (Tamil)", engine: "edge_tts" }],
    });
    vi.spyOn(visitorService, "generateWelcomeAudio").mockResolvedValue({
      audio_hash: "abc123",
      audio_url: null,
      fallback_to_browser_tts: true,
      sentence_timings: [
        { index: 0, text: "Good Morning, Dr. Priya Natarajan!", start: 0, end: 2.0 },
        { index: 1, text: "A very warm welcome to iGRID Laboratory.", start: 2.0, end: 4.5 },
      ],
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete window.speechSynthesis;
    delete window.SpeechSynthesisUtterance;
  });

  it("renders all 9 sections, extracts PDF fields without manual typing, requires admin approval, generates TTS welcome, and saves profile", async () => {
    const user = userEvent.setup();

    vi.spyOn(visitorService, "extractPdfGuestProfile").mockResolvedValueOnce({
      pdf_filename: "dr_priya_profile.pdf",
      page_count: 2,
      is_scanned: false,
      ocr_used: false,
      temporary_pdf_id: "11111111-1111-4111-8111-111111111111",
      temporary_pdf_token: "signed-temp-token",
      extracted_fields: {
        full_name: "Dr. Priya Natarajan",
        email: "priya@igridpartner.example",
        linkedin_profile: "https://linkedin.com/in/priya-natarajan",
        github_profile: null,
        job_role: "Lead Robotics Researcher",
        current_designation: "Principal Scientist",
        organization: "Kaveri Robotics Institute",
        professional_experience: "10 years in autonomous mobile robots",
        major_achievements: "National Robotics Innovation Award 2025",
        skills_specializations: "ROS2, SLAM, Sensor Fusion",
        projects_contributions: "Autonomous Warehouse Rover",
        educational_qualification: "Ph.D. Robotics",
        awards_certifications: null,
        current_professional_position: "Director of Autonomy",
      },
      display_fields: {
        full_name: "Dr. Priya Natarajan",
        github_profile: "Not Available",
        awards_certifications: "Not Available",
      },
      missing_fields: ["github_profile", "awards_certifications"],
      field_sources: {
        full_name: "GEMINI_EXTRACTED",
        email: "GEMINI_EXTRACTED",
        organization: "GEMINI_EXTRACTED",
      },
      fallback_used: false,
    });

    vi.spyOn(visitorService, "generateWelcomeSpeech").mockResolvedValueOnce({
      welcome_speech:
        "Good Morning, Dr. Priya Natarajan!\n\nA very warm welcome to iGRID Laboratory.",
      language: "en",
      fallback_used: false,
    });

    vi.spyOn(visitorService, "getWelcomeVoices").mockResolvedValue({
      en: [{ id: "en-IN-NeerjaNeural", label: "Neerja (English)", engine: "edge_tts" }],
      ta: [{ id: "ta-IN-PallaviNeural", label: "Pallavi (Tamil)", engine: "edge_tts" }],
    });
    vi.spyOn(visitorService, "generateWelcomeAudio").mockResolvedValue({
      audio_hash: "abc123",
      audio_url: null,
      fallback_to_browser_tts: true,
      sentence_timings: [
        { index: 0, text: "Good Morning, Dr. Priya Natarajan!", start: 0, end: 2.0 },
        { index: 1, text: "A very warm welcome to iGRID Laboratory.", start: 2.0, end: 4.5 },
      ],
    });

    const registerSpy = vi.spyOn(visitorService, "registerVisitor").mockResolvedValueOnce({
      visitor: {
        id: "22222222-2222-4222-8222-222222222222",
        full_name: "Dr. Priya Natarajan",
        pdf_document_name: "dr_priya_profile.pdf",
        pdf_page_count: 2,
      },
      visit: {
        id: "33333333-3333-4333-8333-333333333333",
        status: "PENDING",
      },
    });

    render(<PdfGuestRegistrationPage />);

    // Verify all 8 ordered sections exist
    expect(screen.getByText("1. PDF Upload")).toBeInTheDocument();
    expect(screen.getByText("2. Processing Status")).toBeInTheDocument();
    expect(screen.getByText("3. Extracted Details")).toBeInTheDocument();
    expect(screen.getByText("4. Admin Review / Approve")).toBeInTheDocument();
    expect(screen.getByText("5. Guest Photo")).toBeInTheDocument();
    expect(screen.getByText("6. Voice Assistant")).toBeInTheDocument();
    expect(screen.getByText("7. Speech Preview / Edit")).toBeInTheDocument();
    expect(screen.getByText("8. Save")).toBeInTheDocument();

    // Generate Speech button is disabled before admin approval
    const genBtn = screen.getByRole("button", { name: /Generate AI Welcome Speech/i });
    expect(genBtn).toBeDisabled();

    // Upload a sample PDF file
    const fileInput = document.getElementById("guest-pdf-input");
    const sampleFile = new File(["%PDF-1.4\nSample Guest PDF"], "dr_priya_profile.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(fileInput, { target: { files: [sampleFile] } });

    // Wait for extracted fields to populate automatically
    expect(await screen.findByDisplayValue("Dr. Priya Natarajan")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Kaveri Robotics Institute")).toBeInTheDocument();
    expect(screen.getByText(/Uploaded PDF: dr_priya_profile\.pdf/i)).toBeInTheDocument();
    expect(screen.getAllByText("Not Available").length).toBeGreaterThanOrEqual(2);

    // Admin approves extracted details -> unlocks welcome speech generation
    await user.click(screen.getByRole("button", { name: /Approve Extracted Details/i }));
    expect(genBtn).not.toBeDisabled();

    await user.click(genBtn);
    expect(
      await screen.findByDisplayValue(/A very warm welcome to iGRID Laboratory/i)
    ).toBeInTheDocument();

    // Preview TTS Play & Pause controls
    await user.click(screen.getByRole("button", { name: /Play Welcome/i }));
    await waitFor(() => expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole("button", { name: /^Pause$/i }));
    expect(window.speechSynthesis.pause).toHaveBeenCalledTimes(1);

    // Grant required consents and save profile
    await user.click(screen.getByLabelText(/Data Processing Consent/i));
    await user.click(screen.getByLabelText(/Voice & Audio Welcome Consent/i));

    await user.click(screen.getByRole("button", { name: /Save Guest Profile & Appointment/i }));

    await waitFor(() => expect(registerSpy).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText(/Guest Profile & Voice Welcome Saved Successfully/i)
    ).toBeInTheDocument();
  });

  it("automatically plays personalized welcome introduction with synchronized text on guest arrival check-in", async () => {
    render(
      <CheckInConfirmation
        scannedToken="v1.abc.def.ghi"
        checkedInResult={{
          visit_id: "visit-101",
          visitor_id: "visitor-101",
          visitor_name: "Dr. Priya Natarajan",
          visit_status: "CHECKED_IN",
          check_in_time: "2026-12-17T10:30:00Z",
          guest_arrival_profile: {
            visit_id: "visit-101",
            visitor_id: "visitor-101",
            full_name: "Dr. Priya Natarajan",
            email: "priya@igridpartner.example",
            linkedin_profile: "Not Available",
            github_profile: "Not Available",
            job_role: "Lead Robotics Researcher",
            current_designation: "Principal Scientist",
            organization: "Kaveri Robotics Institute",
            professional_experience: "10 years",
            major_achievements: "National Robotics Award",
            skills_specializations: "ROS2, SLAM",
            projects_contributions: "Autonomous Rover",
            educational_qualification: "Ph.D. Robotics",
            awards_certifications: "Not Available",
            current_professional_position: "Director of Autonomy",
            host_name: "Dr. Meera",
            visit_purpose: "Robotics Demo",
            scheduled_date: "2026-12-17",
            scheduled_time: "10:30:00",
            arrival_confirmed: true,
            photo_consent: false,
            has_photo: false,
            pdf_document_name: "dr_priya_profile.pdf",
            welcome_speech_text: "Good Morning, Dr. Priya Natarajan! Welcome to iGRID Laboratory.",
            welcome_speech_approved: true,
            audio_preferences: { language: "en", rate: 0.96, auto_play_on_arrival: true },
          },
        }}
        onCancel={vi.fn()}
      />
    );

    expect(screen.getByText(/Scheduled Guest Arrival Confirmed/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Kaveri Robotics Institute/i).length).toBeGreaterThanOrEqual(1);
    await waitFor(() => expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(1));
  });
});
