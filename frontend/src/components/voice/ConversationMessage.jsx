import { UI_COPY } from "../../utils/voicePrompts";

export function ConversationMessage({
  sender = "assistant",
  text,
  language = "en",
  isSpeaking = false,
}) {
  const copy = UI_COPY[language] || UI_COPY.en;
  const isAssistant = sender === "assistant";

  return (
    <div
      className={`rounded-2xl border p-4 ${
        isAssistant
          ? "border-slate-200 bg-white text-slate-900"
          : "ml-auto max-w-xl border-slate-900 bg-slate-900 text-white"
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide">
        <span className={isAssistant ? "text-slate-500" : "text-slate-300"}>
          {isAssistant ? copy.assistantLabel : copy.youSaidLabel}
        </span>
        {isAssistant && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {isSpeaking ? `${copy.captionsBadge} • Speaking` : copy.captionsBadge}
          </span>
        )}
      </div>
      <p className="text-sm leading-relaxed">{text}</p>
    </div>
  );
}
