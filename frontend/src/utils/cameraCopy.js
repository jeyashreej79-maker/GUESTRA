import { LANGUAGES } from "../types/voiceAssistant";

export const CAMERA_STATUS = {
  STARTING: "starting",
  ACTIVE: "active",
  DENIED: "denied",
  DISCONNECTED: "disconnected",
  UNAVAILABLE: "unavailable",
};

export function maskSensitiveValue(value = "") {
  const cleaned = String(value || "").trim();
  if (!cleaned) return "";
  if (cleaned.length <= 4) return "****";
  return `${"*".repeat(Math.max(4, cleaned.length - 4))}${cleaned.slice(-4)}`;
}

export function buildVoiceSummaryText(analysis, { language = LANGUAGES.EN, unmaskSensitive = false } = {}) {
  const isTa = language === LANGUAGES.TA;
  if (!analysis) return "";

  const extracted = analysis.extracted_text || {};
  const parts = [];

  if (isTa) {
    parts.push("கேமரா பட பகுப்பாய்வு முடிந்தது.");
    if (analysis.face_detected) {
      parts.push("முகம் கண்டறியப்பட்டது. முகப் படத்தை வைத்து ஒருவரின் அடையாளத்தைக் கணிக்க முடியாது.");
    }
    if (extracted.full_name) {
      parts.push(`படிக்கப்பட்ட பெயர்: ${extracted.full_name}.`);
    }
    if (analysis.organization || extracted.organization) {
      parts.push(`நிறுவனம்: ${analysis.organization || extracted.organization}.`);
    }
    if (analysis.visit_purpose) {
      parts.push(`வருகையின் நோக்கம்: ${analysis.visit_purpose}.`);
    }
    if (extracted.id_number) {
      const idVal = unmaskSensitive ? extracted.id_number : maskSensitiveValue(extracted.id_number);
      parts.push(`அடையாள எண் (${unmaskSensitive ? "வெளிப்படுத்தப்பட்டது" : "மறைக்கப்பட்டது"}): ${idVal}.`);
    }
    if (Array.isArray(analysis.missing_fields) && analysis.missing_fields.length > 0) {
      parts.push(`மீதமுள்ள அல்லது உறுதிப்படுத்தப்படாத விவரங்கள்: ${analysis.missing_fields.join(", ")}.`);
    }
    parts.push("சேமிப்பதற்கு முன் திரையில் உள்ள விவரங்களைச் சரிபார்த்து உறுதிப்படுத்தவும்.");
  } else {
    parts.push("Camera image analysis is complete.");
    if (analysis.face_detected) {
      parts.push("A face was detected. A face image cannot be used to identify a person.");
    }
    if (extracted.full_name) {
      parts.push(`Detected name on card: ${extracted.full_name}.`);
    }
    if (analysis.organization || extracted.organization) {
      parts.push(`Organization: ${analysis.organization || extracted.organization}.`);
    }
    if (analysis.visit_purpose) {
      parts.push(`Visit purpose: ${analysis.visit_purpose}.`);
    }
    if (extracted.id_number) {
      const idVal = unmaskSensitive ? extracted.id_number : maskSensitiveValue(extracted.id_number);
      parts.push(`ID number (${unmaskSensitive ? "unmasked" : "masked for privacy"}): ${idVal}.`);
    }
    if (Array.isArray(analysis.missing_fields) && analysis.missing_fields.length > 0) {
      parts.push(`Missing or unverified fields needed: ${analysis.missing_fields.join(", ")}.`);
    } else {
      parts.push("Please review any unverified fields on screen.");
    }
    parts.push("Please confirm your details before we save your check-in.");
  }

  return parts.join(" ");
}

export const CAMERA_COPY = {
  [LANGUAGES.EN]: {
    sectionTitle: "Smart Camera Check-In",
    sectionSubtitle:
      "Preview your camera safely. Nothing is captured or analyzed until you give explicit consent and press Capture Photo.",
    privacyTitle: "Camera Privacy & Anti-Identification Notice",
    privacyBody:
      "GUESTRA never uses facial recognition, never identifies you from your face, and never guesses hidden phone numbers, emails, or IDs. Temporary images are deleted immediately after processing unless you separately consent to photo storage.",
    statuses: {
      starting: "Starting camera",
      active: "Camera active",
      denied: "Permission denied",
      disconnected: "Camera disconnected",
      unavailable: "Camera unavailable",
    },
    statusHelp: {
      starting: "Requesting read-only local preview from your browser camera...",
      active: "Live preview is active locally. No frame is captured until you consent and click Capture Photo.",
      denied: "Camera permission was denied. Allow browser camera access and retry, or use fallback.",
      disconnected: "Camera stream was disconnected. Reconnect your webcam and click Retry Camera.",
      unavailable: "No browser camera device was detected. Connect a webcam and click Retry Camera.",
    },
    photoConsentLabel:
      "I explicitly consent to capture one camera photo for temporary Gemini Vision quality/document check.",
    documentConsentLabel:
      "Optional: I explicitly consent to OCR reading visible text on an ID card or visitor badge I hold up.",
    storageConsentLabel:
      "Optional: I separately consent to store this photo with my visit record (otherwise deleted immediately after analysis).",
    consentRequiredTag: "Required for camera capture",
    consentOptionalTag: "Optional • Unchecked by default",
    consentMissingError: "Please check the explicit photo-processing consent box before capturing.",
    captureButton: "Capture Photo",
    capturingButton: "Capturing...",
    analyzingTitle: "Analyzing Image Safely",
    analyzingSubtitle:
      "Stripping image metadata and running privacy-guarded Gemini analysis. Please wait a moment.",
    analysisResultTitle: "Gemini Image Assessment (Unverified Draft)",
    unverifiedBadge: "Unverified until guest confirms",
    faceDetectedLabel: "Face Detected",
    documentDetectedLabel: "Document / Badge Detected",
    imageQualityLabel: "Image Quality",
    yes: "Yes",
    no: "No",
    extractedOcrTitle: "Visible Text Extracted (OCR)",
    missingFieldsLabel: "Missing Fields Needed",
    warningsLabel: "Privacy & Quality Notices",
    fallbackBanner:
      "Gemini Vision is unavailable right now — fallback mode is active. Please enter or verify your details manually below.",
    voiceTitle: "Voice Summary & Captions",
    replayVoice: "Play / Replay Summary",
    pauseVoice: "Pause",
    resumeVoice: "Resume",
    unmaskIdBtn: "Read ID Unmasked",
    maskIdBtn: "Mask Sensitive ID",
    voiceConfirmBtn: "Confirm by Voice",
    listeningLabel: "Listening for 'confirm'...",
    voiceDeniedNote: "Microphone access unavailable or declined — use the confirmation form below.",
    confirmPanelTitle: "Confirm & Edit Your Visit Details",
    confirmCheckbox: "I confirm that the visitor details above are accurate and verified by me.",
    dataConsentCheckbox:
      "I give explicit data-processing consent for iGrid Laboratory to store my confirmed visit details.",
    submitConfirmedBtn: "Confirm & Complete Check-In",
    retakeBtn: "Retake / Clear Temporary Image",
    switchManualBtn: "Fill Manual Form Instead",
    fallbackTitle: "Camera Unavailable — Manual Fallback",
    fallbackUploadLabel: "Manual Photo Upload Fallback (Consented)",
    analyzeUploadedBtn: "Analyze Uploaded Photo",
    continueManualBtn: "Continue with Manual Details Form",
    manualFormTitle: "Manual Visitor Details Fallback",
    submitErrorFriendly:
      "We could not complete image analysis right now. Please verify or enter your details manually below.",
  },
  [LANGUAGES.TA]: {
    sectionTitle: "ஸ்மார்ட் கேமரா பதிவு",
    sectionSubtitle:
      "உங்கள் கேமரா முன்னோட்டம். நீங்கள் வெளிப்படையான ஒப்புதல் அளித்து 'புகைப்படம் எடு' பொத்தானை அழுத்தும் வரை எதுவும் சேமிக்கப்படாது.",
    privacyTitle: "கேமரா தனியுரிமை அறிவிப்பு",
    privacyBody:
      "GUESTRA முக அடையாளம் காணுதலைப் பயன்படுத்தாது; முகத்தைப் பார்த்து தனிப்பட்ட விவரங்களைக் கணிக்காது. தனி சேமிப்பு ஒப்புதல் இல்லாவிட்டால் தற்காலிகப் படம் உடனே நீக்கப்படும்.",
    statuses: {
      starting: "Starting camera",
      active: "Camera active",
      denied: "Permission denied",
      disconnected: "Camera disconnected",
      unavailable: "Camera unavailable",
    },
    statusHelp: {
      starting: "உலாவி கேமரா முன்னோட்டம் தொடங்கப்படுகிறது...",
      active: "நேரடி முன்னோட்டம் இயங்குகிறது. ஒப்புதல் அளித்து பொத்தானை அழுத்திய பிறகே படம் எடுக்கப்படும்.",
      denied: "கேமரா அனுமதி மறுக்கப்பட்டது. கைமுறை படிவம் அல்லது பதிவேற்றத்தைப் பயன்படுத்தலாம்.",
      disconnected: "கேமரா இணைப்பு துண்டிக்கப்பட்டது. மீண்டும் இணைத்து முயற்சிக்கவும்.",
      unavailable: "கேமரா கருவி கிடைக்கவில்லை. கீழே உள்ள கைமுறைப் படிவத்தைப் பயன்படுத்தவும்.",
    },
    photoConsentLabel:
      "ஒற்றைப் புகைப்படம் எடுத்து Gemini பகுப்பாய்வு செய்ய வெளிப்படையான ஒப்புதல் அளிக்கிறேன்.",
    documentConsentLabel:
      "விருப்பம்: நான் காட்டும் அடையாள அட்டையில் உள்ள எழுத்துகளை (OCR) படிக்க ஒப்புதல் அளிக்கிறேன்.",
    storageConsentLabel:
      "விருப்பம்: என் வருகைப் பதிவோடு இந்தப் புகைப்படத்தைச் சேமிக்க தனி ஒப்புதல் அளிக்கிறேன்.",
    consentRequiredTag: "கேமரா பதிவுக்கு அவசியம்",
    consentOptionalTag: "விருப்பத்தேர்வு • முன்னிருப்பாகத் தேர்ந்தெடுக்கப்படாது",
    consentMissingError: "புகைப்படம் எடுப்பதற்கு முன் ஒப்புதல் பெட்டியைத் தேர்ந்தெடுக்கவும்.",
    captureButton: "Capture Photo",
    capturingButton: "எடுக்கிறது...",
    analyzingTitle: "படம் பாதுகாப்பாக பகுப்பாய்வு செய்யப்படுகிறது",
    analyzingSubtitle:
      "படத்தின் மெட்டாடேட்டா நீக்கப்பட்டு Gemini பகுப்பாய்வு நடைபெறுகிறது.",
    analysisResultTitle: "Gemini பட பகுப்பாய்வு (சரிபார்க்கப்படாதது)",
    unverifiedBadge: "விருந்தினர் உறுதிப்படுத்தும் வரை சரிபார்க்கப்படாதது",
    faceDetectedLabel: "முகம் கண்டறியப்பட்டது",
    documentDetectedLabel: "ஆவணம் / அட்டை",
    imageQualityLabel: "படத் தரம்",
    yes: "ஆம்",
    no: "இல்லை",
    extractedOcrTitle: "கண்டறியப்பட்ட எழுத்துகள் (OCR)",
    missingFieldsLabel: "தேவையான விவரங்கள்",
    warningsLabel: "தனியுரிமை & தர எச்சரிக்கைகள்",
    fallbackBanner:
      "Gemini தற்போது கிடைக்கவில்லை — கைமுறை மாற்று முறை செயலில் உள்ளது.",
    voiceTitle: "குரல் சுருக்கம் & எழுத்து வசனம்",
    replayVoice: "மீண்டும் கேள்",
    pauseVoice: "இடைநிறுத்து",
    resumeVoice: "தொடர்",
    unmaskIdBtn: "ID எண்ணைக் கேள்",
    maskIdBtn: "ID எண்ணை மறை",
    voiceConfirmBtn: "குரல் மூலம் உறுதிப்படுத்து",
    listeningLabel: "'Confirm' எனச் சொல்லவும்...",
    voiceDeniedNote: "மைக்ரோஃபோன் கிடைக்கவில்லை — கீழே உள்ள படிவத்தைப் பயன்படுத்தவும்.",
    confirmPanelTitle: "உங்கள் விவரங்களைச் சரிபார்த்து உறுதிப்படுத்தவும்",
    confirmCheckbox: "மேற்கண்ட விவரங்கள் சரியானவை என்பதை நான் உறுதிப்படுத்துகிறேன்.",
    dataConsentCheckbox:
      "உறுதிப்படுத்தப்பட்ட வருகை விவரங்களை iGrid ஆய்வகம் சேமிக்க வெளிப்படையான ஒப்புதல் அளிக்கிறேன்.",
    submitConfirmedBtn: "உறுதிப்படுத்தி பதிவை முடி",
    retakeBtn: "மீண்டும் எடு / தற்காலிகப் படத்தை நீக்கு",
    switchManualBtn: "கைமுறைப் படிவத்திற்கு மாறு",
    fallbackTitle: "கேமரா கிடைக்கவில்லை — கைமுறை மாற்று",
    fallbackUploadLabel: "கைமுறை புகைப்படப் பதிவேற்றம் (ஒப்புதலுடன்)",
    analyzeUploadedBtn: "பதிவேற்றிய படத்தைப் பகுப்பாய்வு செய்",
    continueManualBtn: "கைமுறை விவரப் படிவத்திற்குச் செல்",
    manualFormTitle: "கைமுறை விருந்தினர் விவரப் படிவம்",
    submitErrorFriendly:
      "பட பகுப்பாய்வை முடிக்க முடியவில்லை. கீழே உங்கள் விவரங்களை உள்ளிடவும்.",
  },
};
