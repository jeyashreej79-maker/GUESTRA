import { useState } from "react";
import { registerVisitor } from "../../services/visitorService";
import {
  INITIAL_CONSENTS,
  INITIAL_FORM_DATA,
  LANGUAGES,
  PROFILE_SOURCES,
} from "../../types/voiceAssistant";
import { KIOSK_COPY, KIOSK_SCREENS } from "../../utils/kioskCopy";
import { CameraOnboardingFlow } from "../camera";
import { PdfGuestRegistrationPage } from "../pdf";
import { LanguageSelector } from "../voice";
import { ConsentScreen } from "./ConsentScreen";
import { DetailsReviewScreen } from "./DetailsReviewScreen";
import { ErrorScreen } from "./ErrorScreen";
import { KioskProgressBar } from "./KioskProgressBar";
import { ManualRegistrationScreen } from "./ManualRegistrationScreen";
import { QRPassScreen } from "./QRPassScreen";
import { RegistrationModeScreen } from "./RegistrationModeScreen";
import { RegistrationSuccessScreen } from "./RegistrationSuccessScreen";
import { SubmissionLoadingScreen } from "./SubmissionLoadingScreen";
import { VoiceRegistrationScreen } from "./VoiceRegistrationScreen";
import { WelcomeScreen } from "./WelcomeScreen";

export function GuestKiosk() {
  const [language, setLanguage] = useState(LANGUAGES.EN);
  const [screen, setScreen] = useState(KIOSK_SCREENS.WELCOME);
  const [registrationMode, setRegistrationMode] = useState("voice");
  const [formData, setFormData] = useState({ ...INITIAL_FORM_DATA });
  const [fieldSources, setFieldSources] = useState({});
  const [consents, setConsents] = useState({ ...INITIAL_CONSENTS });
  const [voiceUsed, setVoiceUsed] = useState(false);
  const [registrationResult, setRegistrationResult] = useState(null);

  const copy = KIOSK_COPY[language] || KIOSK_COPY.en;

  const resetKiosk = () => {
    setScreen(KIOSK_SCREENS.WELCOME);
    setRegistrationMode("voice");
    setFormData({ ...INITIAL_FORM_DATA });
    setFieldSources({});
    setConsents({ ...INITIAL_CONSENTS });
    setVoiceUsed(false);
    setRegistrationResult(null);
  };

  const submitRegistration = async ({
    finalData = formData,
    finalConsents = consents,
    finalSources = fieldSources,
    usedVoice = voiceUsed,
  } = {}) => {
    setScreen(KIOSK_SCREENS.LOADING);
    try {
      const profileSource = usedVoice
        ? PROFILE_SOURCES.GUEST_SPOKEN
        : Object.values(finalSources).includes(PROFILE_SOURCES.GEMINI_EXTRACTED)
        ? PROFILE_SOURCES.GEMINI_EXTRACTED
        : PROFILE_SOURCES.GUEST_TYPED;

      const mappedSources = { ...finalSources };
      if (finalData.visit_purpose?.trim()) {
        mappedSources.purpose =
          finalSources.visit_purpose || finalSources.purpose || profileSource;
      }
      delete mappedSources.visit_purpose;

      const payload = {
        full_name: finalData.full_name.trim(),
        organization: finalData.organization.trim(),
        host_name: finalData.host_name.trim(),
        purpose: finalData.visit_purpose.trim(),
        phone: finalData.phone.trim(),
        email: finalData.email.trim().toLowerCase(),
        follow_up_notes: (finalData.follow_up_notes || "").trim(),
        profile_source: profileSource,
        field_sources: mappedSources,
        data_processing_consent: Boolean(finalConsents.data_processing_consent),
        voice_processing_consent: Boolean(finalConsents.voice_processing_consent),
        voice_data_processed: Boolean(usedVoice),
        photo_consent: Boolean(finalConsents.photo_consent),
        consent_text_version: `v1.0-${language}`,
      };

      const response = await registerVisitor(payload);
      setRegistrationResult(response);
      setScreen(KIOSK_SCREENS.SUCCESS);
    } catch {
      // Never expose raw API errors or technical stack details to kiosk guests.
      setScreen(KIOSK_SCREENS.ERROR);
    }
  };

  const handleSubmitAsTypedOnly = () => {
    const typedSources = {};
    for (const [k, v] of Object.entries(formData)) {
      if (v && String(v).trim()) {
        typedSources[k] = PROFILE_SOURCES.GUEST_TYPED;
      }
    }
    const nextConsents = { ...consents, voice_processing_consent: false };
    setVoiceUsed(false);
    setFieldSources(typedSources);
    setConsents(nextConsents);
    submitRegistration({
      finalData: formData,
      finalConsents: nextConsents,
      finalSources: typedSources,
      usedVoice: false,
    });
  };

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            {copy.labBadge}
          </p>
        </div>
        <LanguageSelector language={language} onChange={setLanguage} />
      </div>

      <KioskProgressBar currentScreen={screen} language={language} />

      {screen === KIOSK_SCREENS.WELCOME && (
        <WelcomeScreen
          language={language}
          onStart={() => setScreen(KIOSK_SCREENS.MODE)}
          onStartCamera={() => {
            setRegistrationMode("camera");
            setScreen(KIOSK_SCREENS.CAMERA);
          }}
        />
      )}

      {screen === KIOSK_SCREENS.MODE && (
        <RegistrationModeScreen
          language={language}
          onSelectVoice={() => {
            setRegistrationMode("voice");
            setScreen(KIOSK_SCREENS.VOICE);
          }}
          onSelectManual={() => {
            setRegistrationMode("manual");
            setScreen(KIOSK_SCREENS.MANUAL);
          }}
          onSelectCamera={() => {
            setRegistrationMode("camera");
            setScreen(KIOSK_SCREENS.CAMERA);
          }}
          onSelectPdf={() => {
            setRegistrationMode("pdf");
            setScreen(KIOSK_SCREENS.PDF);
          }}
          onBack={() => setScreen(KIOSK_SCREENS.WELCOME)}
        />
      )}

      {screen === KIOSK_SCREENS.CAMERA && (
        <CameraOnboardingFlow
          language={language}
          onRegistrationComplete={(response) => {
            setRegistrationResult(response);
            setScreen(KIOSK_SCREENS.SUCCESS);
          }}
          onBack={() => setScreen(KIOSK_SCREENS.MODE)}
          onError={() => setScreen(KIOSK_SCREENS.ERROR)}
        />
      )}

      {screen === KIOSK_SCREENS.PDF && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setScreen(KIOSK_SCREENS.MODE)}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            {copy.backButton}
          </button>
          <PdfGuestRegistrationPage
            onSavedSuccess={(response) => {
              setRegistrationResult(response);
            }}
          />
        </div>
      )}

      {screen === KIOSK_SCREENS.VOICE && (
        <VoiceRegistrationScreen
          language={language}
          onLanguageChange={setLanguage}
          initialFormData={formData}
          initialFieldSources={fieldSources}
          onDetailsCollected={({ formData: collected, fieldSources: sources, voiceUsed: used }) => {
            setFormData(collected);
            setFieldSources(sources);
            setVoiceUsed(Boolean(used));
            setScreen(KIOSK_SCREENS.REVIEW);
          }}
          onSwitchToManual={(partialData, partialSources) => {
            setFormData(partialData);
            setFieldSources(partialSources);
            setRegistrationMode("manual");
            setScreen(KIOSK_SCREENS.MANUAL);
          }}
          onBack={() => setScreen(KIOSK_SCREENS.MODE)}
        />
      )}

      {screen === KIOSK_SCREENS.MANUAL && (
        <ManualRegistrationScreen
          language={language}
          initialFormData={formData}
          initialFieldSources={fieldSources}
          onContinueToReview={({ formData: manualData, fieldSources: sources }) => {
            setFormData(manualData);
            setFieldSources(sources);
            setScreen(KIOSK_SCREENS.REVIEW);
          }}
          onSwitchToVoice={() => {
            setRegistrationMode("voice");
            setScreen(KIOSK_SCREENS.VOICE);
          }}
          onBack={() => setScreen(KIOSK_SCREENS.MODE)}
        />
      )}

      {screen === KIOSK_SCREENS.REVIEW && (
        <DetailsReviewScreen
          language={language}
          formData={formData}
          fieldSources={fieldSources}
          onUpdateField={(key, value) => {
            setFormData((prev) => ({ ...prev, [key]: value }));
            setFieldSources((prev) => ({ ...prev, [key]: PROFILE_SOURCES.GUEST_TYPED }));
          }}
          onConfirm={() => setScreen(KIOSK_SCREENS.CONSENT)}
          onBack={() =>
            setScreen(
              registrationMode === "voice" ? KIOSK_SCREENS.VOICE : KIOSK_SCREENS.MANUAL
            )
          }
        />
      )}

      {screen === KIOSK_SCREENS.CONSENT && (
        <ConsentScreen
          language={language}
          consents={consents}
          voiceUsed={voiceUsed}
          onUpdateConsent={(key, value) =>
            setConsents((prev) => ({ ...prev, [key]: value }))
          }
          onSubmit={() => submitRegistration()}
          onSubmitAsTypedOnly={handleSubmitAsTypedOnly}
          onBack={() => setScreen(KIOSK_SCREENS.REVIEW)}
        />
      )}

      {screen === KIOSK_SCREENS.LOADING && (
        <SubmissionLoadingScreen language={language} />
      )}

      {screen === KIOSK_SCREENS.SUCCESS && (
        <RegistrationSuccessScreen
          language={language}
          registrationResult={registrationResult}
          onViewQrPass={() => setScreen(KIOSK_SCREENS.QR_PASS)}
          onRegisterAnother={resetKiosk}
        />
      )}

      {screen === KIOSK_SCREENS.QR_PASS && (
        <QRPassScreen
          language={language}
          registrationResult={registrationResult}
          onBackToSummary={() => setScreen(KIOSK_SCREENS.SUCCESS)}
          onDone={resetKiosk}
        />
      )}

      {screen === KIOSK_SCREENS.ERROR && (
        <ErrorScreen
          language={language}
          onRetry={() => submitRegistration()}
          onEditDetails={() => setScreen(KIOSK_SCREENS.REVIEW)}
          onStartOver={resetKiosk}
        />
      )}
    </section>
  );
}
