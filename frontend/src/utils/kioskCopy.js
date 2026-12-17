import { LANGUAGES } from "../types/voiceAssistant";

export const KIOSK_SCREENS = {
  WELCOME: "welcome",
  MODE: "mode",
  VOICE: "voice",
  MANUAL: "manual",
  CAMERA: "camera",
  PDF: "pdf",
  REVIEW: "review",
  CONSENT: "consent",
  LOADING: "loading",
  SUCCESS: "success",
  QR_PASS: "qr_pass",
  ERROR: "error",
};

export const KIOSK_COPY = {
  [LANGUAGES.EN]: {
    labBadge: "iGrid Laboratory • Smart Guest Reception",
    underTwoMinutes: "Complete in under 2 minutes",
    welcomeTitle: "Welcome to iGrid Laboratory",
    welcomeSubtitle:
      "Check in effortlessly using your voice or the touch form. Your host will be notified as soon as you complete registration.",
    privacyTitle: "Your Privacy Comes First",
    privacyNotice:
      "We only collect the details needed for your laboratory visit. Raw microphone audio is never saved by default, and your information is stored only after your explicit consent.",
    startCheckIn: "Begin Guest Check-In",
    startCameraCheckIn: "Start Camera Check-In",
    chooseModeTitle: "How would you like to register?",
    chooseModeSubtitle:
      "Select the option most comfortable for you. You can switch anytime.",
    voiceOptionTitle: "Voice Assistant",
    voiceOptionDesc:
      "Answer one question at a time in English or Tamil with live captions.",
    manualOptionTitle: "Touch Form",
    manualOptionDesc:
      "Type your visitor details directly on screen at your own pace.",
    cameraOptionTitle: "Camera Smart Check-In",
    cameraOptionDesc:
      "Capture a single consented frame, analyze safely with Gemini, and hear a voice summary.",
    pdfOptionTitle: "AI PDF Upload & Welcome",
    pdfOptionDesc:
      "Upload a guest PDF resume/profile to auto-extract details and generate a personalized voice welcome.",
    backButton: "Back",
    voiceScreenTitle: "Guided Voice Registration",
    voiceScreenSubtitle:
      "Speak clearly or type your answer below. Live captions are shown for every prompt.",
    manualScreenTitle: "Visitor Registration Form",
    manualScreenSubtitle:
      "Fill in your details below. Provide at least a phone number or email address.",
    continueToReview: "Review My Details",
    switchToVoiceMode: "Switch to Voice Assistant",
    switchToManualMode: "Switch to Touch Form",
    reviewTitle: "Review & Edit Your Details",
    reviewSubtitle:
      "Check every field below—including any automatic suggestions—and edit anything before giving consent.",
    sourceLabelPrefix: "Source",
    aiSuggestedBadge: "AI Suggested",
    confirmAndProceed: "Looks Good — Continue to Consent",
    editDetails: "Edit Details",
    consentTitle: "Privacy & Consent Preferences",
    consentSubtitle:
      "Please review each consent item separately before completing your check-in.",
    completeRegistration: "Submit Registration",
    voiceDeclinedSwitchNotice:
      "You declined voice processing consent. You can still submit your details as typed text without saving voice processing consent.",
    submitAsTypedButton: "Submit as Typed Text Only",
    loadingTitle: "Completing Your Registration",
    loadingSubtitle:
      "We are securely registering your visit request with iGrid Laboratory reception. This takes just a moment.",
    successTitle: "You're All Set — Registration Submitted",
    successSubtitle:
      "Your visit request has been received. Please keep your reference details below for check-in.",
    visitorRefLabel: "Visitor Reference Number",
    visitStatusLabel: "Visit Status",
    qrPassTitle: "Visitor QR Pass",
    qrPendingNote:
      "Your visit is currently awaiting admin approval. Once approved, your signed QR pass will activate for gate check-in.",
    qrReadyNote:
      "Present this QR pass at the iGrid Laboratory security desk for fast check-in.",
    viewQrPassButton: "View QR Pass & Check-In Guide",
    checkInInstructionsTitle: "Check-In Instructions",
    checkInInstructions: [
      "Keep your Visitor Reference Number ready at the iGrid Laboratory reception desk.",
      "Once your host or administrator approves your visit, scan your QR pass with Security Staff.",
      "Wear your visitor badge visibly throughout your time in the laboratory.",
    ],
    supportContactTitle: "Need Help? Reception Support",
    supportContactText:
      "Contact the iGrid Laboratory Front Desk at reception@igridlab.example or Ext. 4100.",
    registerAnotherGuest: "Register Another Guest",
    qrScreenTitle: "Your iGrid Lab QR Pass",
    qrScreenSubtitle:
      "Show this screen to Security Staff at the laboratory entrance.",
    backToSummary: "Back to Confirmation",
    doneReset: "Done & Return to Welcome",
    errorTitle: "We Couldn't Complete Check-In Right Now",
    errorFriendlyBody:
      "Something interrupted your registration before it could be saved. Your details on this screen are still intact—please try again or ask the reception desk for help.",
    tryAgain: "Try Again",
    startOver: "Start Over",
    progressLabels: ["Welcome", "Mode", "Details", "Review", "Consent", "Complete"],
  },
  [LANGUAGES.TA]: {
    labBadge: "iGrid ஆய்வகம் • ஸ்மார்ட் விருந்தினர் வரவேற்பு",
    underTwoMinutes: "2 நிமிடங்களுக்குள் முடிக்கலாம்",
    welcomeTitle: "iGrid ஆய்வகத்திற்கு நல்வரவு",
    welcomeSubtitle:
      "உங்கள் குரல் அல்லது தொடு படிவம் மூலம் எளிதாகப் பதிவு செய்யுங்கள். பதிவு முடிந்ததும் உங்கள் விருந்தோம்பியருக்குத் தெரிவிக்கப்படும்.",
    privacyTitle: "உங்கள் தனியுரிமை எங்கள் முன்னுரிமை",
    privacyNotice:
      "ஆய்வக வருகைக்குத் தேவையான விவரங்களை மட்டுமே சேகரிக்கிறோம். முன்னிருப்பாக குரல் ஒலிப்பதிவு சேமிக்கப்படாது; உங்கள் வெளிப்படையான ஒப்புதலுக்குப் பிறகே விவரங்கள் சேமிக்கப்படும்.",
    startCheckIn: "விருந்தினர் பதிவைத் தொடங்கு",
    startCameraCheckIn: "கேமரா பதிவைத் தொடங்கு",
    chooseModeTitle: "எவ்வாறு பதிவு செய்ய விரும்புகிறீர்கள்?",
    chooseModeSubtitle:
      "உங்களுக்கு வசதியான முறையைத் தேர்ந்தெடுக்கவும். எப்போது வேண்டுமானாலும் மாற்றலாம்.",
    voiceOptionTitle: "குரல் உதவியாளர்",
    voiceOptionDesc:
      "தமிழ் அல்லது ஆங்கிலத்தில் நேரடி வசனங்களுடன் ஒரு நேரத்தில் ஒரு கேள்விக்கு பதிலளிக்கவும்.",
    manualOptionTitle: "தொடு படிவம்",
    manualOptionDesc:
      "திரையில் உள்ள படிவத்தில் உங்கள் விவரங்களை நேரடியாகத் தட்டச்சு செய்யவும்.",
    cameraOptionTitle: "கேமரா ஸ்மார்ட் பதிவு",
    cameraOptionDesc:
      "ஒப்புதலுடன் ஒரு படம் எடுத்து, Gemini பகுப்பாய்வு & குரல் சுருக்கத்துடன் பதிவு செய்யவும்.",
    pdfOptionTitle: "AI PDF பதிவேற்றம் & வரவேற்பு",
    pdfOptionDesc:
      "விருந்தினர் PDF ஆவணத்தைப் பதிவேற்றி விவரங்களை தானாகப் பெற்று குரல் வரவேற்பு உருவாக்கவும்.",
    backButton: "பின்செல்",
    voiceScreenTitle: "வழிகாட்டப்பட்ட குரல் பதிவு",
    voiceScreenSubtitle:
      "தெளிவாகப் பேசவும் அல்லது கீழே தட்டச்சு செய்யவும். ஒவ்வொரு கேள்விக்கும் எழுத்து வசனம் காட்டப்படும்.",
    manualScreenTitle: "விருந்தினர் பதிவுப் படிவம்",
    manualScreenSubtitle:
      "கீழே உள்ள விவரங்களை நிரப்பவும். தொலைபேசி எண் அல்லது மின்னஞ்சல் அவசியம்.",
    continueToReview: "விவரங்களைச் சரிபார்",
    switchToVoiceMode: "குரல் உதவியாளருக்கு மாறு",
    switchToManualMode: "தொடு படிவத்திற்கு மாறு",
    reviewTitle: "உங்கள் விவரங்களைச் சரிபார்த்து திருத்தவும்",
    reviewSubtitle:
      "தானியங்கி பரிந்துரைகள் உட்பட அனைத்து விவரங்களையும் ஒப்புதல் அளிப்பதற்கு முன் சரிபார்க்கவும்.",
    sourceLabelPrefix: "மூலம்",
    aiSuggestedBadge: "AI பரிந்துரை",
    confirmAndProceed: "சரியாக உள்ளது — ஒப்புதலுக்குத் தொடர்",
    editDetails: "விவரங்களைத் திருத்து",
    consentTitle: "தனியுரிமை மற்றும் ஒப்புதல் விருப்பங்கள்",
    consentSubtitle:
      "பதிவை முடிப்பதற்கு முன் ஒவ்வொரு ஒப்புதலையும் தனித்தனியாகத் தேர்ந்தெடுக்கவும்.",
    completeRegistration: "பதிவைச் சமர்ப்பி",
    voiceDeclinedSwitchNotice:
      "குரல் செயலாக்க ஒப்புதல் மறுக்கப்பட்டது. குரல் தரவு இல்லாமல் தட்டச்சு செய்த விவரங்களாகப் பதிவு செய்யலாம்.",
    submitAsTypedButton: "தட்டச்சு செய்த விவரங்களாக மட்டும் சமர்ப்பி",
    loadingTitle: "உங்கள் பதிவு செயலாக்கப்படுகிறது",
    loadingSubtitle:
      "iGrid ஆய்வக வரவேற்பில் உங்கள் வருகைப் பதிவு பாதுகாப்பாகச் சேமிக்கப்படுகிறது. சிறிது நேரம் காத்திருக்கவும்.",
    successTitle: "பதிவு வெற்றிகரமாக சமர்ப்பிக்கப்பட்டது",
    successSubtitle:
      "உங்கள் வருகை கோரிக்கை பெறப்பட்டது. கீழே உள்ள குறிப்பு விவரங்களை வைத்திருங்கள்.",
    visitorRefLabel: "விருந்தினர் குறிப்பு எண்",
    visitStatusLabel: "வருகை நிலை",
    qrPassTitle: "விருந்தினர் QR அனுமதிச் சீட்டு",
    qrPendingNote:
      "உங்கள் வருகை நிர்வாக அனுமதிக்காகக் காத்திருக்கிறது. அனுமதி கிடைத்ததும் QR அனுமதிச் சீட்டு செயல்படும்.",
    qrReadyNote:
      "விரைவான நுழைவுக்கு iGrid ஆய்வக பாதுகாப்புப் பிரிவில் இந்த QR அனுமதிச் சீட்டைக் காட்டவும்.",
    viewQrPassButton: "QR அனுமதிச் சீட்டு & வழிகாட்டியைக் காண்",
    checkInInstructionsTitle: "நுழைவு வழிமுறைகள்",
    checkInInstructions: [
      "iGrid ஆய்வக வரவேற்புப் பிரிவில் உங்கள் விருந்தினர் குறிப்பு எண்ணைத் தயாராக வைத்திருக்கவும்.",
      "நிர்வாக அனுமதி கிடைத்தவுடன் பாதுகாப்பு ஊழியர்களிடம் உங்கள் QR அனுமதிச் சீட்டை ஸ்கேன் செய்யவும்.",
      "ஆய்வகத்திற்குள் இருக்கும்போது உங்கள் விருந்தினர் அடையாள அட்டையை அணிந்திருக்கவும்.",
    ],
    supportContactTitle: "உதவி தேவையா? வரவேற்புத் தொடர்பு",
    supportContactText:
      "iGrid ஆய்வக வரவேற்புப் பிரிவை reception@igridlab.example அல்லது உள் எண் 4100-இல் தொடர்பு கொள்ளவும்.",
    registerAnotherGuest: "மற்றொரு விருந்தினரைப் பதிவு செய்",
    qrScreenTitle: "உங்கள் iGrid ஆய்வக QR அனுமதிச் சீட்டு",
    qrScreenSubtitle:
      "ஆய்வக நுழைவாயிலில் பாதுகாப்பு ஊழியர்களிடம் இந்தத் திரையைக் காட்டவும்.",
    backToSummary: "உறுதிப்படுத்தலுக்குத் திரும்பு",
    doneReset: "முடிந்தது — முகப்புக்குத் திரும்பு",
    errorTitle: "இப்போது பதிவை முடிக்க முடியவில்லை",
    errorFriendlyBody:
      "உங்கள் பதிவைச் சேமிக்கும்போது இடையூறு ஏற்பட்டது. உங்கள் விவரங்கள் பாதுகாப்பாக உள்ளன—மீண்டும் முயற்சிக்கவும் அல்லது வரவேற்புப் பிரிவில் உதவி கேட்கவும்.",
    tryAgain: "மீண்டும் முயற்சி செய்",
    startOver: "புதிதாகத் தொடங்கு",
    progressLabels: ["வரவேற்பு", "முறை", "விவரம்", "சரிபார்ப்பு", "ஒப்புதல்", "நிறைவு"],
  },
};
