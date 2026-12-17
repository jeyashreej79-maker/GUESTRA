import { useState } from "react";
import { PROFILE_SOURCES } from "../../types/voiceAssistant";
import { KIOSK_COPY } from "../../utils/kioskCopy";
import { EMAIL_REGEX, PHONE_REGEX, UI_COPY } from "../../utils/voicePrompts";
import { Button } from "../common";

const REVIEW_FIELDS = [
  { key: "full_name", type: "text", required: true },
  { key: "organization", type: "text", required: false },
  { key: "host_name", type: "text", required: true },
  { key: "phone", type: "tel", required: false },
  { key: "email", type: "email", required: false },
  { key: "visit_purpose", type: "text", required: true },
  { key: "follow_up_notes", type: "textarea", required: false },
];

export function DetailsReviewScreen({
  language = "en",
  formData,
  fieldSources = {},
  onUpdateField,
  onConfirm,
  onBack,
}) {
  const kioskCopy = KIOSK_COPY[language] || KIOSK_COPY.en;
  const copy = UI_COPY[language] || UI_COPY.en;
  const [errors, setErrors] = useState({});

  const handleConfirm = () => {
    const nextErrors = {};
    if (!formData.full_name || formData.full_name.trim().length < 2) {
      nextErrors.full_name = `${copy.fields.full_name} is required.`;
    }
    if (!formData.host_name || formData.host_name.trim().length < 2) {
      nextErrors.host_name = `${copy.fields.host_name} is required.`;
    }
    if (!formData.visit_purpose || formData.visit_purpose.trim().length < 3) {
      nextErrors.visit_purpose = `${copy.fields.visit_purpose} is required.`;
    }

    const phone = (formData.phone || "").trim();
    const email = (formData.email || "").trim().toLowerCase();
    if (!phone && !email) {
      nextErrors.contact = copy.contactRequiredNotice;
    }
    if (phone && (!PHONE_REGEX.test(phone) || phone.replace(/\D/g, "").length < 7)) {
      nextErrors.phone = copy.invalidPhoneNotice;
    }
    if (email && !EMAIL_REGEX.test(email)) {
      nextErrors.email = copy.invalidEmailNotice;
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) {
      onConfirm();
    }
  };

  return (
    <div className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">{kioskCopy.reviewTitle}</h2>
        <p className="mt-1 text-base text-slate-600">{kioskCopy.reviewSubtitle}</p>
      </div>

      {errors.contact && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {errors.contact}
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        {REVIEW_FIELDS.map(({ key, type, required }) => {
          const source = fieldSources[key];
          const isAiSuggested = source === PROFILE_SOURCES.GEMINI_EXTRACTED;
          const spanClass =
            key === "visit_purpose" || key === "follow_up_notes" ? "sm:col-span-2" : "";

          return (
            <div key={key} className={spanClass}>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={`review-${key}`} className="text-sm font-semibold text-slate-800">
                  {copy.fields[key]} {required ? "*" : ""}
                </label>
                {source && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      isAiSuggested
                        ? "bg-indigo-100 text-indigo-900"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {isAiSuggested ? `${kioskCopy.aiSuggestedBadge} • ` : ""}
                    {kioskCopy.sourceLabelPrefix}: {source}
                  </span>
                )}
              </div>

              {type === "textarea" ? (
                <textarea
                  id={`review-${key}`}
                  rows={2}
                  value={formData[key] || ""}
                  onChange={(e) => onUpdateField(key, e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              ) : (
                <input
                  id={`review-${key}`}
                  type={type}
                  value={formData[key] || ""}
                  onChange={(e) => onUpdateField(key, e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-slate-300 px-4 py-2.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              )}

              {errors[key] && <p className="mt-1 text-xs text-rose-600">{errors[key]}</p>}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <Button type="button" variant="secondary" onClick={onBack} className="min-h-[52px] px-6 text-base">
          {kioskCopy.editDetails}
        </Button>
        <Button type="button" onClick={handleConfirm} className="min-h-[52px] px-8 text-base">
          {kioskCopy.confirmAndProceed}
        </Button>
      </div>
    </div>
  );
}
