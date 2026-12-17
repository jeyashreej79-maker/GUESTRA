import { useEffect, useMemo, useState } from "react";
import { useSpeechRecognition, useSpeechSynthesis } from "../../hooks";
import { buildVoiceSummaryText, CAMERA_COPY } from "../../utils/cameraCopy";
import { Button } from "../common";

/**
 * Reads Gemini/OCR analysis summary aloud in English or Tamil, shows exact captions,
 * masks sensitive ID values by default, and offers voice confirmation with manual fallback.
 */
export function VoiceSummaryPanel({
  analysis,
  language = "en",
  onVoiceConfirmed,
  onFallbackToManual,
}) {
  const copy = CAMERA_COPY[language] || CAMERA_COPY.en;
  const [unmaskSensitive, setUnmaskSensitive] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState("");

  const { speak, pause, resume, cancel, isSpeaking, isPaused, isSupported: ttsSupported } =
    useSpeechSynthesis({ language });

  const captionText = useMemo(
    () => buildVoiceSummaryText(analysis, { language, unmaskSensitive }),
    [analysis, language, unmaskSensitive]
  );

  const hasSensitiveId = Boolean(analysis?.extracted_text?.id_number);

  const {
    isSupported: sttSupported,
    isListening,
    permissionDenied,
    startListening,
    stopListening,
  } = useSpeechRecognition({
    language,
    onResult: (transcript) => {
      const normalized = (transcript || "").toLowerCase();
      if (
        normalized.includes("confirm") ||
        normalized.includes("yes") ||
        normalized.includes("ok") ||
        normalized.includes("save") ||
        normalized.includes("உறுதி") ||
        normalized.includes("ஆம்")
      ) {
        setVoiceFeedback("Voice confirmation heard.");
        onVoiceConfirmed?.();
      } else if (normalized.includes("unmask") || normalized.includes("read id")) {
        setUnmaskSensitive(true);
      } else {
        setVoiceFeedback(
          `Heard "${transcript}". Please say "confirm" or use the confirmation form below.`
        );
      }
    },
    onUnclear: (code) => {
      if (code === "not-allowed" || code === "service-not-allowed") {
        setVoiceFeedback(copy.voiceDeniedNote);
      } else {
        setVoiceFeedback(copy.voiceDeniedNote);
      }
    },
  });

  useEffect(() => {
    if (captionText && ttsSupported) {
      speak(captionText);
    }
    return () => {
      cancel();
      stopListening();
    };
  }, [captionText, ttsSupported, speak, cancel, stopListening]);

  if (!analysis) return null;

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-900 p-5 text-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold">{copy.voiceTitle}</h3>
        <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold">
          {language === "ta" ? "தமிழ் (ta-IN)" : "English (en-IN)"}
        </span>
      </div>

      <p
        aria-live="polite"
        className="rounded-xl bg-white/10 p-4 text-sm leading-relaxed text-slate-100"
      >
        {captionText}
      </p>

      {voiceFeedback && (
        <p role="status" className="text-xs text-amber-300">
          {voiceFeedback}
        </p>
      )}

      {(permissionDenied || !sttSupported) && (
        <p className="text-xs text-slate-300">{copy.voiceDeniedNote}</p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => speak(captionText)}
          disabled={!ttsSupported}
          className="min-h-[40px] text-xs"
        >
          {copy.replayVoice}
        </Button>

        {isSpeaking && !isPaused && (
          <Button type="button" variant="secondary" onClick={pause} className="min-h-[40px] text-xs">
            {copy.pauseVoice}
          </Button>
        )}

        {isPaused && (
          <Button type="button" variant="secondary" onClick={resume} className="min-h-[40px] text-xs">
            {copy.resumeVoice}
          </Button>
        )}

        {hasSensitiveId && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => setUnmaskSensitive((prev) => !prev)}
            className="min-h-[40px] text-xs"
          >
            {unmaskSensitive ? copy.maskIdBtn : copy.unmaskIdBtn}
          </Button>
        )}

        {sttSupported && !permissionDenied && (
          <Button
            type="button"
            variant="secondary"
            onClick={startListening}
            className="min-h-[40px] text-xs"
          >
            {isListening ? copy.listeningLabel : copy.voiceConfirmBtn}
          </Button>
        )}

        {onFallbackToManual && (
          <Button
            type="button"
            variant="secondary"
            onClick={onFallbackToManual}
            className="min-h-[40px] text-xs"
          >
            {copy.switchManualBtn}
          </Button>
        )}
      </div>
    </div>
  );
}
