export const LANGUAGES = {
  EN: "en",
  TA: "ta",
};

export const PROFILE_SOURCES = {
  GUEST_TYPED: "GUEST_TYPED",
  GUEST_SPOKEN: "GUEST_SPOKEN",
  GEMINI_EXTRACTED: "GEMINI_EXTRACTED",
  PDF_AI_EXTRACTED: "PDF_AI_EXTRACTED",
  STAFF_ENTERED: "STAFF_ENTERED",
  GOOGLE_OAUTH: "GOOGLE_OAUTH",
};

export const VOICE_STEPS = [
  "welcome",
  "full_name",
  "organization",
  "host_name",
  "visit_purpose",
  "phone",
  "email",
  "confirm",
  "consent_data",
  "consent_voice",
  "consent_photo",
  "complete",
];

export const INITIAL_FORM_DATA = {
  full_name: "",
  organization: "",
  host_name: "",
  visit_purpose: "",
  phone: "",
  email: "",
  follow_up_notes: "",
};

export const INITIAL_CONSENTS = {
  data_processing_consent: false,
  voice_processing_consent: false,
  photo_consent: false,
};
