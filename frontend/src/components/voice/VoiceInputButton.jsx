import { UI_COPY } from "../../utils/voicePrompts";

export function VoiceInputButton({
  isListening,
  isSupported,
  permissionDenied,
  disabled = false,
  language = "en",
  onStart,
  onStop,
}) {
  const copy = UI_COPY[language] || UI_COPY.en;
  const isBlocked = disabled || !isSupported || permissionDenied;

  return (
    <button
      type="button"
      disabled={isBlocked}
      onClick={isListening ? onStop : onStart}
      aria-pressed={isListening}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition ${
        isBlocked
          ? "cursor-not-allowed bg-slate-200 text-slate-500"
          : isListening
          ? "bg-rose-600 text-white hover:bg-rose-700"
          : "bg-indigo-600 text-white hover:bg-indigo-700"
      }`}
    >
      <span
        className={`h-2.5 w-2.5 rounded-full ${
          isListening ? "animate-pulse bg-white" : isBlocked ? "bg-slate-400" : "bg-indigo-200"
        }`}
      />
      {isListening ? copy.stopListening : copy.tapToSpeak}
    </button>
  );
}
