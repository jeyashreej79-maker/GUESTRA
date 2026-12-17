import { LANGUAGES } from "../types/voiceAssistant";

export const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const PHONE_REGEX = /^\+?[0-9\s\-()]{7,20}$/;

export const UI_COPY = {
  [LANGUAGES.EN]: {
    brandTitle: "GUESTRA — iGrid Lab Smart Reception",
    targetTimeBadge: "Target onboarding: under 2 minutes",
    startVoice: "Start Voice Assistant",
    useManualForm: "Use Manual Form",
    switchToManual: "Switch to Manual Form",
    switchToVoice: "Back to Voice Assistant",
    pause: "Pause",
    resume: "Resume",
    replay: "Replay",
    back: "Back",
    restart: "Restart",
    skip: "Skip",
    sendTextAnswer: "Submit Answer",
    typePlaceholder: "Or type your answer here...",
    listening: "Listening... Please speak clearly.",
    tapToSpeak: "Tap to Speak",
    stopListening: "Stop Listening",
    micDeniedNotice:
      "Microphone permission was denied or unavailable. You can type your answers below or switch to the manual form anytime.",
    micUnsupportedNotice:
      "Voice recognition is not supported in this browser. Please type your answers or use the manual form.",
    unclearRepeat:
      "I could not understand that clearly. Could you please repeat or type your answer?",
    contactRequiredNotice:
      "Please provide either a phone number or an email address so we can reach you.",
    invalidPhoneNotice:
      "That phone number looks incomplete. Please share a valid phone number (at least 7 digits) or skip to enter your email.",
    invalidEmailNotice:
      "That email address does not look valid. Please repeat a valid email or edit it.",
    voiceConsentDeclinedInfo:
      "Voice processing consent was declined. Your text details can still be submitted as typed input without storing voice data.",
    pausedNotice: "Voice assistant is paused. Tap Resume or type your answer.",
    submitting: "Completing your registration...",
    registrationCompleteTitle: "Registration Submitted",
    registrationCompleteBody:
      "Your visit request is now pending iGrid Lab admin approval. Please keep your reference ID.",
    visitIdLabel: "Visit Reference ID",
    statusLabel: "Current Status",
    duplicateAlert:
      "A possible earlier visitor profile matched your contact details. Your new visit has been recorded separately.",
    registerAnother: "Register Another Guest",
    captionsBadge: "Live Spoken Caption",
    youSaidLabel: "Your Input",
    assistantLabel: "GUESTRA Assistant",
    acceptButton: "Yes, I Consent",
    declineButton: "No, Decline",
    requiredTag: "Required",
    optionalTag: "Optional",
    confirmPanelTitle: "Review & Confirm Your Details",
    confirmPanelSubtitle:
      "Please verify all extracted details below before giving consent. No missing fields were guessed.",
    confirmAndContinue: "Confirm Details & Continue",
    editInManual: "Edit in Full Form",
    manualFormTitle: "Manual Guest Registration Form",
    manualFormSubtitle:
      "Complete or edit your details directly. Required fields are marked with *.",
    submitRegistration: "Complete Registration",
    fields: {
      full_name: "Full Name",
      organization: "Organization / Institution",
      host_name: "Whom are you meeting? (Host Name)",
      visit_purpose: "Purpose of Visit",
      phone: "Phone Number",
      email: "Email Address",
      follow_up_notes: "Additional Notes (Optional)",
    },
    stepTitles: {
      welcome: "Welcome",
      full_name: "Full Name",
      organization: "Organization",
      host_name: "Host",
      visit_purpose: "Purpose",
      phone: "Phone",
      email: "Email",
      confirm: "Confirm Details",
      consent_data: "Data Consent",
      consent_voice: "Voice Consent",
      consent_photo: "Photo Consent",
      complete: "Completed",
    },
  },
  [LANGUAGES.TA]: {
    brandTitle: "GUESTRA — iGrid ஆய்வக வரவேற்பு",
    targetTimeBadge: "இலக்கு நேரம்: 2 நிமிடங்களுக்குள்",
    startVoice: "குரல் உதவியாளரைத் தொடங்கு",
    useManualForm: "கைமுறை படிவத்தைப் பயன்படுத்து",
    switchToManual: "கைமுறை படிவத்திற்கு மாறு",
    switchToVoice: "குரல் உதவியாளருக்குத் திரும்பு",
    pause: "இடைநிறுத்து",
    resume: "தொடர்",
    replay: "மீண்டும் கேள்",
    back: "பின்செல்",
    restart: "மீண்டும் தொடங்கு",
    skip: "தவிர்",
    sendTextAnswer: "பதிலைச் சமர்ப்பி",
    typePlaceholder: "அல்லது இங்கே தட்டச்சு செய்யவும்...",
    listening: "கேட்கிறது... தெளிவாகப் பேசவும்.",
    tapToSpeak: "பேச அழுத்தவும்",
    stopListening: "நிறுத்து",
    micDeniedNotice:
      "மைக்ரோஃபோன் அனுமதி மறுக்கப்பட்டது அல்லது கிடைக்கவில்லை. கீழே தட்டச்சு செய்யலாம் அல்லது கைமுறை படிவத்தைப் பயன்படுத்தலாம்.",
    micUnsupportedNotice:
      "இந்த உலாவியில் குரல் அறிதல் ஆதரிக்கப்படவில்லை. தயவுசெய்து தட்டச்சு செய்யவும் அல்லது கைமுறை படிவத்தைப் பயன்படுத்தவும்.",
    unclearRepeat:
      "உங்கள் பதில் தெளிவாகப் புரியவில்லை. தயவுசெய்து மீண்டும் கூறவும் அல்லது தட்டச்சு செய்யவும்.",
    contactRequiredNotice:
      "தொடர்பு கொள்ள தொலைபேசி எண் அல்லது மின்னஞ்சல் முகவரியை வழங்கவும்.",
    invalidPhoneNotice:
      "தொலைபேசி எண் முழுமையற்றதாக உள்ளது. சரியான எண்ணை வழங்கவும் அல்லது மின்னஞ்சலுக்குத் தவிர்க்கவும்.",
    invalidEmailNotice:
      "மின்னஞ்சல் முகவரி சரியானதாக இல்லை. சரியான மின்னஞ்சலை வழங்கவும்.",
    voiceConsentDeclinedInfo:
      "குரல் செயலாக்க ஒப்புதல் மறுக்கப்பட்டது. குரல் தரவைச் சேமிக்காமல் தட்டச்சு செய்த விவரங்களாகப் பதிவு செய்யலாம்.",
    pausedNotice: "குரல் உதவியாளர் இடைநிறுத்தப்பட்டுள்ளது. தொடரவும் அல்லது தட்டச்சு செய்யவும்.",
    submitting: "உங்கள் பதிவு சமர்ப்பிக்கப்படுகிறது...",
    registrationCompleteTitle: "பதிவு சமர்ப்பிக்கப்பட்டது",
    registrationCompleteBody:
      "உங்கள் வருகை கோரிக்கை iGrid ஆய்வக நிர்வாக ஒப்புதலுக்காக நிலுவையில் உள்ளது.",
    visitIdLabel: "வருகை குறிப்பு எண்",
    statusLabel: "தற்போதைய நிலை",
    duplicateAlert:
      "இதே தொடர்பு விவரங்களுடன் முந்தைய பதிவு கண்டறியப்பட்டது. புதிய வருகை தனித்தனியாகப் பதிவு செய்யப்பட்டுள்ளது.",
    registerAnother: "மற்றொரு விருந்தினரைப் பதிவு செய்",
    captionsBadge: "பேச்சு உரை",
    youSaidLabel: "உங்கள் பதில்",
    assistantLabel: "GUESTRA உதவியாளர்",
    acceptButton: "ஆம், ஒப்புக்கொள்கிறேன்",
    declineButton: "இல்லை, மறுக்கிறேன்",
    requiredTag: "கட்டாயம்",
    optionalTag: "விருப்பம்",
    confirmPanelTitle: "விவரங்களைச் சரிபார்த்து உறுதிப்படுத்தவும்",
    confirmPanelSubtitle:
      "ஒப்புதல் அளிக்கும் முன் அனைத்து விவரங்களையும் சரிபார்க்கவும். விடுபட்ட தகவல்கள் எதுவும் யூகிக்கப்படவில்லை.",
    confirmAndContinue: "விவரங்களை உறுதிப்படுத்தி தொடர்",
    editInManual: "முழுப் படிவத்தில் திருத்து",
    manualFormTitle: "கைமுறை விருந்தினர் பதிவுப் படிவம்",
    manualFormSubtitle:
      "உங்கள் விவரங்களை நேரடியாகப் பூர்த்தி செய்யவும். * குறியிட்டவை கட்டாயம்.",
    submitRegistration: "பதிவை நிறைவு செய்",
    fields: {
      full_name: "முழுப் பெயர்",
      organization: "நிறுவனம் / கல்வி நிலையம்",
      host_name: "யாரைச் சந்திக்கிறீர்கள்? (அழைப்பாளர் பெயர்)",
      visit_purpose: "வருகையின் நோக்கம்",
      phone: "தொலைபேசி எண்",
      email: "மின்னஞ்சல் முகவரி",
      follow_up_notes: "கூடுதல் குறிப்புகள் (விருப்பம்)",
    },
    stepTitles: {
      welcome: "வரவேற்பு",
      full_name: "பெயர்",
      organization: "நிறுவனம்",
      host_name: "அழைப்பாளர்",
      visit_purpose: "நோக்கம்",
      phone: "தொலைபேசி",
      email: "மின்னஞ்சல்",
      confirm: "உறுதிப்படுத்தல்",
      consent_data: "தரவு ஒப்புதல்",
      consent_voice: "குரல் ஒப்புதல்",
      consent_photo: "புகைப்பட ஒப்புதல்",
      complete: "நிறைவு",
    },
  },
};

export const STEP_PROMPTS = {
  [LANGUAGES.EN]: {
    welcome:
      "Welcome to iGrid Laboratory! I am GUESTRA, your smart reception assistant. We can complete your registration in under two minutes. Choose English or Tamil, then tap Start Voice Assistant or Use Manual Form.",
    full_name: "First, may I have your full name, please?",
    organization:
      "Which organization or institution are you visiting from? You can also tap Skip if independent.",
    host_name: "Whom are you meeting at iGrid Laboratory today?",
    visit_purpose: "What is the purpose of your visit today?",
    phone:
      "Please share your phone number, or tap Skip if you prefer to share your email instead.",
    email:
      "Please share your email address, or tap Skip if you already provided a phone number.",
    confirm:
      "Here are the details I gathered. Please review everything carefully and confirm if it looks accurate.",
    consent_data:
      "Do you give explicit consent for iGrid Laboratory to collect and process your visit details for security and visitor management?",
    consent_voice:
      "Do you consent to voice processing for this session? We do not save raw audio by default, and voice recordings are never stored without your explicit consent.",
    consent_photo:
      "Would you like to give optional consent for a visitor pass photograph? Declining photo consent will not stop your registration.",
    complete:
      "Thank you! Your registration has been submitted and is now pending approval.",
  },
  [LANGUAGES.TA]: {
    welcome:
      "iGrid ஆய்வகத்திற்கு நல்வரவு! நான் GUESTRA, உங்கள் வரவேற்பு உதவியாளர். இரண்டு நிமிடங்களுக்குள் உங்கள் பதிவை முடிக்கலாம். தமிழ் அல்லது ஆங்கிலத்தைத் தேர்ந்தெடுத்து தொடரவும்.",
    full_name: "முதலில், உங்கள் முழுப் பெயரைக் கூறவும்.",
    organization:
      "நீங்கள் எந்த நிறுவனம் அல்லது கல்வி நிலையத்திலிருந்து வருகிறீர்கள்? இல்லையெனில் தவிர் என்பதை அழுத்தலாம்.",
    host_name: "இன்று iGrid ஆய்வகத்தில் யாரைச் சந்திக்கிறீர்கள்?",
    visit_purpose: "இன்றைய உங்கள் வருகையின் நோக்கம் என்ன?",
    phone:
      "தயவுசெய்து உங்கள் தொலைபேசி எண்ணைக் கூறவும், அல்லது மின்னஞ்சல் வழங்க விரும்பினால் தவிர் என்பதை அழுத்தவும்.",
    email:
      "தயவுசெய்து உங்கள் மின்னஞ்சல் முகவரியைக் கூறவும். ஏற்கனவே தொலைபேசி எண் வழங்கியிருந்தால் தவிர்க்கலாம்.",
    confirm:
      "உங்கள் விவரங்கள் கீழே காட்டப்பட்டுள்ளன. அனைத்தும் சரியாக உள்ளதா எனச் சரிபார்த்து உறுதிப்படுத்தவும்.",
    consent_data:
      "பாதுகாப்பு மற்றும் வருகையாளர் மேலாண்மைக்காக உங்கள் விவரங்களைச் சேகரித்து செயலாக்க iGrid ஆய்வகத்திற்கு வெளிப்படையான ஒப்புதல் அளிக்கிறீர்களா?",
    consent_voice:
      "இந்தப் பதிவிற்கான குரல் செயலாக்கத்திற்கு ஒப்புதல் அளிக்கிறீர்களா? இயல்பாகவே ஒலிப்பதிவுகள் சேமிக்கப்படாது; உங்கள் வெளிப்படையான ஒப்புதலின்றி குரல் பதிவுகள் சேமிக்கப்படாது.",
    consent_photo:
      "விருந்தினர் அடையாள அட்டைக்காகப் புகைப்படம் எடுக்க விருப்ப ஒப்புதல் அளிக்கிறீர்களா? மறுத்தாலும் உங்கள் பதிவு தொடரும்.",
    complete:
      "நன்றி! உங்கள் பதிவு சமர்ப்பிக்கப்பட்டு நிர்வாக ஒப்புதலுக்காக நிலுவையில் உள்ளது.",
  },
};

export function validateStepInput(stepId, rawInput, formData, lang) {
  const copy = UI_COPY[lang] || UI_COPY[LANGUAGES.EN];
  const value = (rawInput || "").trim();

  if (stepId === "full_name") {
    if (value.length < 2) {
      return { valid: false, value: "", error: copy.unclearRepeat };
    }
    return { valid: true, value };
  }

  if (stepId === "organization") {
    return { valid: true, value };
  }

  if (stepId === "host_name") {
    if (value.length < 2) {
      return { valid: false, value: "", error: copy.unclearRepeat };
    }
    return { valid: true, value };
  }

  if (stepId === "visit_purpose") {
    if (value.length < 3) {
      return { valid: false, value: "", error: copy.unclearRepeat };
    }
    return { valid: true, value };
  }

  if (stepId === "phone") {
    const digits = value.replace(/\D/g, "");
    if (!PHONE_REGEX.test(value) || digits.length < 7) {
      return { valid: false, value: "", error: copy.invalidPhoneNotice };
    }
    return { valid: true, value };
  }

  if (stepId === "email") {
    const normalized = value.toLowerCase();
    if (!EMAIL_REGEX.test(normalized)) {
      return { valid: false, value: "", error: copy.invalidEmailNotice };
    }
    return { valid: true, value: normalized };
  }

  return { valid: true, value };
}

export function validateManualForm(formData, consents, lang) {
  const copy = UI_COPY[lang] || UI_COPY[LANGUAGES.EN];
  const errors = {};

  if (!formData.full_name || formData.full_name.trim().length < 2) {
    errors.full_name = `${copy.fields.full_name} is required.`;
  }
  if (!formData.host_name || formData.host_name.trim().length < 2) {
    errors.host_name = `${copy.fields.host_name} is required.`;
  }
  if (!formData.visit_purpose || formData.visit_purpose.trim().length < 3) {
    errors.visit_purpose = `${copy.fields.visit_purpose} is required.`;
  }

  const phoneTrimmed = (formData.phone || "").trim();
  const emailTrimmed = (formData.email || "").trim().toLowerCase();
  if (!phoneTrimmed && !emailTrimmed) {
    errors.contact = copy.contactRequiredNotice;
  }
  if (phoneTrimmed && (!PHONE_REGEX.test(phoneTrimmed) || phoneTrimmed.replace(/\D/g, "").length < 7)) {
    errors.phone = copy.invalidPhoneNotice;
  }
  if (emailTrimmed && !EMAIL_REGEX.test(emailTrimmed)) {
    errors.email = copy.invalidEmailNotice;
  }
  if (!consents.data_processing_consent) {
    errors.data_processing_consent = copy.unclearRepeat;
  }

  return errors;
}
