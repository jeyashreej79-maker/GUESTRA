import { LANGUAGES } from "../../types/voiceAssistant";

export function LanguageSelector({ language, onChange }) {
  return (
    <div
      className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1"
      role="group"
      aria-label="Language selector"
    >
      <button
        type="button"
        onClick={() => onChange(LANGUAGES.EN)}
        aria-pressed={language === LANGUAGES.EN}
        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
          language === LANGUAGES.EN
            ? "bg-slate-900 text-white shadow-sm"
            : "text-slate-700 hover:text-slate-900"
        }`}
      >
        English
      </button>
      <button
        type="button"
        onClick={() => onChange(LANGUAGES.TA)}
        aria-pressed={language === LANGUAGES.TA}
        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
          language === LANGUAGES.TA
            ? "bg-slate-900 text-white shadow-sm"
            : "text-slate-700 hover:text-slate-900"
        }`}
      >
        தமிழ்
      </button>
    </div>
  );
}
