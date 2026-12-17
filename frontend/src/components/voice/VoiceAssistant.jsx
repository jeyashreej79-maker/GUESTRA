import { useCallback, useEffect, useRef, useState } from "react";
import { useSpeechRecognition, useSpeechSynthesis } from "../../hooks";
import { extractVisitorDetails, registerVisitor } from "../../services/visitorService";
import {
  INITIAL_CONSENTS,
  INITIAL_FORM_DATA,
  LANGUAGES,
  PROFILE_SOURCES,
  VOICE_STEPS,
} from "../../types/voiceAssistant";
import { STEP_PROMPTS, UI_COPY, validateStepInput } from "../../utils/voicePrompts";
import { Button } from "../common";
import { ConfirmationPanel } from "./ConfirmationPanel";
import { ConsentQuestion } from "./ConsentQuestion";
import { ConversationMessage } from "./ConversationMessage";
import { LanguageSelector } from "./LanguageSelector";
import { ManualFallbackForm } from "./ManualFallbackForm";
import { ProgressStepper } from "./ProgressStepper";
import { VoiceInputButton } from "./VoiceInputButton";

const QUESTION_STEPS = new Set([
  "full_name",
  "organization",
  "host_name",
  "visit_purpose",
  "phone",
  "email",
]);

export function VoiceAssistant({
  initialLanguage,
  language: controlledLanguage,
  onLanguageChange,
  initialStepIndex = 0,
  initialFormData,
  initialFieldSources,
  onDetailsCollected,
  onSwitchToManualScreen,
  hideHeader = false,
} = {}) {
  const [internalLanguage, setInternalLanguage] = useState(initialLanguage || LANGUAGES.EN);
  const language = controlledLanguage || internalLanguage;
  const setLanguage = (nextLang) => {
    setInternalLanguage(nextLang);
    onLanguageChange?.(nextLang);
  };
  const [mode, setMode] = useState("voice"); // "voice" | "manual"
  const [stepIndex, setStepIndex] = useState(initialStepIndex);
  const [formData, setFormData] = useState(() => ({
    ...INITIAL_FORM_DATA,
    ...(initialFormData || {}),
  }));
  const [fieldSources, setFieldSources] = useState(() => ({ ...(initialFieldSources || {}) }));
  const [consents, setConsents] = useState({ ...INITIAL_CONSENTS });
  const [voiceUsed, setVoiceUsed] = useState(false);
  const [detailsConfirmed, setDetailsConfirmed] = useState(false);

  const [typedDraft, setTypedDraft] = useState("");
  const [lastGuestInput, setLastGuestInput] = useState("");
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [voiceConsentDeclined, setVoiceConsentDeclined] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [registrationResult, setRegistrationResult] = useState(null);

  const currentStep = VOICE_STEPS[stepIndex];
  const copy = UI_COPY[language] || UI_COPY.en;
  const prompts = STEP_PROMPTS[language] || STEP_PROMPTS.en;
  const currentCaption = feedbackMessage || prompts[currentStep];

  const speechSynth = useSpeechSynthesis({ language });
  const { speak: speakText } = speechSynth;

  const advanceFromStep = useCallback(
    (nextFormData, currentStepName, nextSourcesArg, nextVoiceUsedArg) => {
      const idx = VOICE_STEPS.indexOf(currentStepName);
      if (idx < 0 || idx >= VOICE_STEPS.length - 1) return;

      const nextStepName = VOICE_STEPS[idx + 1];
      if (nextStepName === "confirm" && onDetailsCollected) {
        speechRec.stopListening?.();
        speechSynth.cancel();
        onDetailsCollected({
          formData: nextFormData,
          fieldSources: nextSourcesArg ?? fieldSources,
          voiceUsed: nextVoiceUsedArg ?? voiceUsed,
        });
        return;
      }

      // Keep one-question flow crisp while never guessing missing values.
      setStepIndex(idx + 1);
      setTypedDraft("");
      setFeedbackMessage("");
    },
    [fieldSources, onDetailsCollected, speechSynth, voiceUsed]
  );

  const handleAnswerSubmission = useCallback(
    async (rawText, source) => {
      if (!QUESTION_STEPS.has(currentStep)) return;

      const trimmed = (rawText || "").trim();
      setLastGuestInput(trimmed);

      if (source === PROFILE_SOURCES.GUEST_SPOKEN) {
        setVoiceUsed(true);
      }

      const validation = validateStepInput(currentStep, trimmed, formData, language);
      if (!validation.valid) {
        setFeedbackMessage(validation.error);
        if (!isPaused) {
          speechSynth.speak(validation.error);
        }
        return;
      }

      const nextData = { ...formData, [currentStep]: validation.value };
      const nextSources = { ...fieldSources };
      if (validation.value) {
        nextSources[currentStep] = source;
      } else {
        delete nextSources[currentStep];
      }

      // Optionally enrich unprovided fields via backend Gemini text extraction (never raw audio).
      if (trimmed.split(/\s+/).length >= 4) {
        setIsProcessing(true);
        try {
          const aiResult = await extractVisitorDetails({
            text: trimmed,
            language,
            inputSource:
              source === PROFILE_SOURCES.GUEST_SPOKEN
                ? PROFILE_SOURCES.GUEST_SPOKEN
                : PROFILE_SOURCES.GEMINI_EXTRACTED,
            existingFields: nextData,
            existingSources: nextSources,
          });
          if (aiResult && !aiResult.fallback_used) {
            for (const key of Object.keys(INITIAL_FORM_DATA)) {
              if (!nextData[key] && aiResult[key]) {
                nextData[key] = aiResult[key];
                nextSources[key] =
                  aiResult.field_sources?.[key] || PROFILE_SOURCES.GEMINI_EXTRACTED;
              }
            }
          }
        } catch {
          // Graceful fallback: direct guest text remains intact.
        } finally {
          setIsProcessing(false);
        }
      }

      setFormData(nextData);
      setFieldSources(nextSources);
      setDetailsConfirmed(false);
      const nextVoiceUsed = voiceUsed || source === PROFILE_SOURCES.GUEST_SPOKEN;
      advanceFromStep(nextData, currentStep, nextSources, nextVoiceUsed);
    },
    [advanceFromStep, currentStep, fieldSources, formData, isPaused, language, speechSynth, voiceUsed]
  );

  const speechRec = useSpeechRecognition({
    language,
    onResult: (transcript) => {
      handleAnswerSubmission(transcript, PROFILE_SOURCES.GUEST_SPOKEN);
    },
    onUnclear: () => {
      setFeedbackMessage(copy.unclearRepeat);
      if (!isPaused) {
        speechSynth.speak(copy.unclearRepeat);
      }
    },
  });

  // Speak step prompt automatically whenever entering a new step in active voice mode.
  const prevStepRef = useRef(null);
  useEffect(() => {
    if (mode !== "voice" || isPaused || currentStep === "welcome") return;
    if (prevStepRef.current !== `${currentStep}-${language}`) {
      prevStepRef.current = `${currentStep}-${language}`;
      speakText(prompts[currentStep]);
    }
  }, [currentStep, isPaused, language, mode, prompts, speakText]);

  const handlePauseToggle = () => {
    if (isPaused) {
      setIsPaused(false);
      speechSynth.resume();
      speechSynth.speak(currentCaption);
    } else {
      setIsPaused(true);
      speechRec.stopListening();
      speechSynth.pause();
    }
  };

  const handleReplay = () => {
    setIsPaused(false);
    speechSynth.speak(currentCaption);
  };

  const handleBack = () => {
    speechRec.stopListening();
    speechSynth.cancel();
    setFeedbackMessage("");
    setVoiceConsentDeclined(false);
    if (stepIndex > 0 && currentStep !== "complete") {
      if (VOICE_STEPS[stepIndex - 1] === "confirm") {
        setDetailsConfirmed(false);
      }
      setStepIndex(stepIndex - 1);
    }
  };

  const handleRestart = () => {
    speechRec.stopListening();
    speechSynth.cancel();
    prevStepRef.current = null;
    setMode("voice");
    setStepIndex(initialStepIndex);
    setFormData({ ...INITIAL_FORM_DATA });
    setFieldSources({});
    setConsents({ ...INITIAL_CONSENTS });
    setVoiceUsed(false);
    setDetailsConfirmed(false);
    setTypedDraft("");
    setLastGuestInput("");
    setFeedbackMessage("");
    setVoiceConsentDeclined(false);
    setIsPaused(false);
    setRegistrationResult(null);
  };

  const submitFinalRegistration = async (finalData, finalConsents, finalSources, usedVoice) => {
    if (!finalConsents.data_processing_consent) {
      setFeedbackMessage(prompts.consent_data);
      return;
    }
    if (usedVoice && !finalConsents.voice_processing_consent) {
      setFeedbackMessage(copy.voiceConsentDeclinedInfo);
      return;
    }

    setIsProcessing(true);
    setFeedbackMessage("");
    try {
      const profileSource = usedVoice
        ? PROFILE_SOURCES.GUEST_SPOKEN
        : Object.values(finalSources).includes(PROFILE_SOURCES.GEMINI_EXTRACTED)
        ? PROFILE_SOURCES.GEMINI_EXTRACTED
        : PROFILE_SOURCES.GUEST_TYPED;

      const payload = {
        full_name: finalData.full_name.trim(),
        organization: finalData.organization.trim(),
        host_name: finalData.host_name.trim(),
        purpose: finalData.visit_purpose.trim(),
        phone: finalData.phone.trim(),
        email: finalData.email.trim().toLowerCase(),
        follow_up_notes: (finalData.follow_up_notes || "").trim(),
        profile_source: profileSource,
        field_sources: {
          ...finalSources,
          ...(finalData.visit_purpose.trim()
            ? {
                purpose:
                  finalSources.visit_purpose ||
                  finalSources.purpose ||
                  profileSource,
              }
            : {}),
        },
        data_processing_consent: true,
        voice_processing_consent: Boolean(finalConsents.voice_processing_consent),
        voice_data_processed: Boolean(usedVoice),
        photo_consent: Boolean(finalConsents.photo_consent),
        consent_text_version: `v1.0-${language}`,
      };
      // Map visit_purpose key to backend tracked field name "purpose".
      delete payload.field_sources.visit_purpose;

      const response = await registerVisitor(payload);
      setRegistrationResult(response);
      setStepIndex(VOICE_STEPS.indexOf("complete"));
    } catch (error) {
      const statusCode = error?.response?.status;
      const safeDetail =
        statusCode && statusCode < 500 && typeof error?.response?.data?.detail === "string"
          ? error.response.data.detail
          : "Registration could not be completed. Please review your details or ask reception for help.";
      setFeedbackMessage(safeDetail);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSkipStep = () => {
    if (currentStep === "organization") {
      setFormData((prev) => ({ ...prev, organization: "" }));
      setStepIndex(stepIndex + 1);
      setFeedbackMessage("");
      return;
    }
    if (currentStep === "phone") {
      setFormData((prev) => ({ ...prev, phone: "" }));
      setStepIndex(stepIndex + 1);
      setFeedbackMessage("");
      return;
    }
    if (currentStep === "email") {
      if (!(formData.phone || "").trim()) {
        setFeedbackMessage(copy.contactRequiredNotice);
        if (!isPaused) speechSynth.speak(copy.contactRequiredNotice);
        return;
      }
      const nextData = { ...formData, email: "" };
      setFormData(nextData);
      if (onDetailsCollected) {
        speechRec.stopListening();
        speechSynth.cancel();
        onDetailsCollected({
          formData: nextData,
          fieldSources,
          voiceUsed,
        });
        return;
      }
      setStepIndex(stepIndex + 1);
      setFeedbackMessage("");
    }
  };

  const handleTypedSubmit = (e) => {
    e.preventDefault();
    handleAnswerSubmission(typedDraft, PROFILE_SOURCES.GUEST_TYPED);
  };

  const handleConfirmDetails = () => {
    setDetailsConfirmed(true);
    setStepIndex(VOICE_STEPS.indexOf("consent_data"));
    setFeedbackMessage("");
  };

  const handleSubmitAsTypedOnly = async () => {
    const typedSources = {};
    for (const [k, v] of Object.entries(formData)) {
      if (v && String(v).trim()) {
        typedSources[k] = PROFILE_SOURCES.GUEST_TYPED;
      }
    }
    setVoiceUsed(false);
    setFieldSources(typedSources);
    setConsents((prev) => ({ ...prev, voice_processing_consent: false }));
    setVoiceConsentDeclined(false);
    setStepIndex(VOICE_STEPS.indexOf("consent_photo"));
  };

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      {/* Header & Language Switcher */}
      {!hideHeader && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">{copy.brandTitle}</h1>
          </div>
          <LanguageSelector
            language={language}
            onChange={(nextLang) => {
              speechSynth.cancel();
              setLanguage(nextLang);
              setFeedbackMessage("");
            }}
          />
        </div>
      )}

      <ProgressStepper currentStep={currentStep} language={language} />

      {/* Assistant Controls */}
      {currentStep !== "complete" && (
        <div className="flex flex-wrap items-center gap-2">
          {mode === "voice" && (
            <>
              <Button type="button" variant="secondary" onClick={handlePauseToggle}>
                {isPaused ? copy.resume : copy.pause}
              </Button>
              <Button type="button" variant="secondary" onClick={handleReplay}>
                {copy.replay}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={stepIndex === 0}
                onClick={handleBack}
              >
                {copy.back}
              </Button>
            </>
          )}
          <Button type="button" variant="secondary" onClick={handleRestart}>
            {copy.restart}
          </Button>
          {mode === "voice" && currentStep !== "welcome" && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                speechRec.stopListening();
                speechSynth.cancel();
                if (onSwitchToManualScreen) {
                  onSwitchToManualScreen(formData, fieldSources);
                } else {
                  setMode("manual");
                }
              }}
            >
              {copy.switchToManual}
            </Button>
          )}
        </div>
      )}

      {/* Microphone status banners */}
      {mode === "voice" && speechRec.permissionDenied && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
        >
          {copy.micDeniedNotice}
        </div>
      )}
      {mode === "voice" && !speechRec.isSupported && (
        <div
          role="status"
          className="rounded-xl border border-slate-200 bg-slate-100 p-3 text-xs text-slate-700"
        >
          {copy.micUnsupportedNotice}
        </div>
      )}
      {isPaused && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-900">
          {copy.pausedNotice}
        </div>
      )}

      {/* Manual Form Fallback Mode */}
      {mode === "manual" && currentStep !== "complete" && (
        <ManualFallbackForm
          initialData={formData}
          initialConsents={consents}
          language={language}
          isSubmitting={isProcessing}
          submitError={feedbackMessage}
          onSwitchToVoice={() => setMode("voice")}
          onSubmit={(manualData, manualConsents) => {
            const manualSources = {};
            for (const [k, v] of Object.entries(manualData)) {
              if (v && String(v).trim()) {
                manualSources[k] = fieldSources[k] || PROFILE_SOURCES.GUEST_TYPED;
              }
            }
            setFormData(manualData);
            setConsents(manualConsents);
            setDetailsConfirmed(true);
            submitFinalRegistration(manualData, manualConsents, manualSources, false);
          }}
        />
      )}

      {/* Voice / Guided Step Flow */}
      {mode === "voice" && (
        <div className="space-y-4">
          {/* Spoken caption always rendered */}
          <ConversationMessage
            sender="assistant"
            text={currentCaption}
            language={language}
            isSpeaking={speechSynth.isSpeaking && !isPaused}
          />

          {lastGuestInput && QUESTION_STEPS.has(currentStep) && (
            <ConversationMessage
              sender="guest"
              text={lastGuestInput}
              language={language}
            />
          )}

          {currentStep === "welcome" && (
            <div className="flex flex-wrap gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <Button
                type="button"
                onClick={() => {
                  setStepIndex(1);
                  setFeedbackMessage("");
                }}
              >
                {copy.startVoice}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  speechSynth.cancel();
                  setMode("manual");
                }}
              >
                {copy.useManualForm}
              </Button>
            </div>
          )}

          {QUESTION_STEPS.has(currentStep) && (
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <VoiceInputButton
                  isListening={speechRec.isListening}
                  isSupported={speechRec.isSupported}
                  permissionDenied={speechRec.permissionDenied}
                  disabled={isPaused || isProcessing}
                  language={language}
                  onStart={() => {
                    speechSynth.cancel();
                    speechRec.startListening();
                  }}
                  onStop={speechRec.stopListening}
                />

                {["organization", "phone", "email"].includes(currentStep) && (
                  <Button type="button" variant="secondary" onClick={handleSkipStep}>
                    {copy.skip}
                  </Button>
                )}
              </div>

              {speechRec.isListening && (
                <p className="text-xs font-medium text-indigo-700">
                  {speechRec.interimTranscript || copy.listening}
                </p>
              )}

              <form onSubmit={handleTypedSubmit} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={typedDraft}
                  onChange={(e) => setTypedDraft(e.target.value)}
                  placeholder={copy.typePlaceholder}
                  aria-label={copy.fields[currentStep] || currentStep}
                  className="min-w-[220px] flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
                <Button type="submit" disabled={isProcessing}>
                  {copy.sendTextAnswer}
                </Button>
              </form>
            </div>
          )}

          {currentStep === "confirm" && (
            <ConfirmationPanel
              formData={formData}
              fieldSources={fieldSources}
              language={language}
              onUpdateField={(key, value) => {
                setDetailsConfirmed(false);
                setFormData((prev) => ({ ...prev, [key]: value }));
                setFieldSources((prev) => ({
                  ...prev,
                  [key]: PROFILE_SOURCES.GUEST_TYPED,
                }));
              }}
              onConfirm={handleConfirmDetails}
              onOpenManualForm={() => setMode("manual")}
            />
          )}

          {currentStep === "consent_data" && detailsConfirmed && (
            <ConsentQuestion
              title={copy.stepTitles.consent_data}
              questionText={prompts.consent_data}
              isRequired
              selectedValue={consents.data_processing_consent}
              language={language}
              warningMessage={feedbackMessage}
              onAccept={() => {
                setConsents((prev) => ({ ...prev, data_processing_consent: true }));
                setFeedbackMessage("");
                setStepIndex(VOICE_STEPS.indexOf("consent_voice"));
              }}
              onDecline={() => {
                setConsents((prev) => ({ ...prev, data_processing_consent: false }));
                setFeedbackMessage(prompts.consent_data);
              }}
            />
          )}

          {currentStep === "consent_voice" && detailsConfirmed && (
            <ConsentQuestion
              title={copy.stepTitles.consent_voice}
              questionText={prompts.consent_voice}
              isRequired={voiceUsed}
              selectedValue={consents.voice_processing_consent}
              language={language}
              warningMessage={voiceConsentDeclined ? copy.voiceConsentDeclinedInfo : ""}
              onAccept={() => {
                setConsents((prev) => ({ ...prev, voice_processing_consent: true }));
                setVoiceConsentDeclined(false);
                setFeedbackMessage("");
                setStepIndex(VOICE_STEPS.indexOf("consent_photo"));
              }}
              onDecline={() => {
                setConsents((prev) => ({ ...prev, voice_processing_consent: false }));
                if (voiceUsed) {
                  setVoiceConsentDeclined(true);
                } else {
                  setStepIndex(VOICE_STEPS.indexOf("consent_photo"));
                }
              }}
              secondaryActionLabel={
                voiceConsentDeclined ? copy.confirmAndContinue : ""
              }
              onSecondaryAction={voiceConsentDeclined ? handleSubmitAsTypedOnly : null}
            />
          )}

          {currentStep === "consent_photo" && detailsConfirmed && (
            <ConsentQuestion
              title={copy.stepTitles.consent_photo}
              questionText={prompts.consent_photo}
              isRequired={false}
              selectedValue={consents.photo_consent}
              language={language}
              warningMessage={feedbackMessage}
              onAccept={() => {
                const updatedConsents = { ...consents, photo_consent: true };
                setConsents(updatedConsents);
                submitFinalRegistration(formData, updatedConsents, fieldSources, voiceUsed);
              }}
              onDecline={() => {
                const updatedConsents = { ...consents, photo_consent: false };
                setConsents(updatedConsents);
                submitFinalRegistration(formData, updatedConsents, fieldSources, voiceUsed);
              }}
            />
          )}

          {currentStep === "complete" && registrationResult && (
            <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
              <h3 className="text-lg font-bold text-emerald-800">
                {copy.registrationCompleteTitle}
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                {copy.registrationCompleteBody}
              </p>

              <dl className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium text-slate-500">{copy.visitIdLabel}</dt>
                  <dd className="font-mono text-xs font-semibold text-slate-900">
                    {registrationResult.visit?.id}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">{copy.statusLabel}</dt>
                  <dd className="font-semibold text-amber-700">
                    {registrationResult.visit?.status}
                  </dd>
                </div>
              </dl>

              {registrationResult.duplicate_detected && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  {copy.duplicateAlert}
                </div>
              )}

              <div className="mt-5">
                <Button type="button" onClick={handleRestart}>
                  {copy.registerAnother}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
