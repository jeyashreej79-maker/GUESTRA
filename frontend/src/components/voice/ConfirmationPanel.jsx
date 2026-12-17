import { useState } from "react";
import { EMAIL_REGEX, PHONE_REGEX, UI_COPY } from "../../utils/voicePrompts";
import { Button } from "../common";

const EDITABLE_FIELDS = [
  { key: "full_name", type: "text", required: true },
  { key: "organization", type: "text", required: false },
  { key: "host_name", type: "text", required: true },
  { key: "visit_purpose", type: "text", required: true },
  { key: "phone", type: "tel", required: false },
  { key: "email", type: "email", required: false },
];

export function ConfirmationPanel({
  formData,
  fieldSources = {},
  language = "en",
  onUpdateField,
  onConfirm,
  onOpenManualForm,
}) {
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
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h3 className="text-lg font-semibold text-slate-900">{copy.confirmPanelTitle}</h3>
      <p className="mt-1 mb-5 text-sm text-slate-600">{copy.confirmPanelSubtitle}</p>

      {errors.contact && (
        <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {errors.contact}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {EDITABLE_FIELDS.map(({ key, type, required }) => {
          const sourceLabel = fieldSources[key];
          return (
            <div key={key} className={key === "visit_purpose" ? "sm:col-span-2" : ""}>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor={`confirm-${key}`}
                  className="text-xs font-semibold text-slate-700"
                >
                  {copy.fields[key]} {required ? "*" : ""}
                </label>
                {sourceLabel && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                    {sourceLabel}
                  </span>
                )}
              </div>
              <input
                id={`confirm-${key}`}
                type={type}
                value={formData[key] || ""}
                onChange={(e) => onUpdateField(key, e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
              {errors[key] && (
                <p className="mt-1 text-xs text-rose-600">{errors[key]}</p>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <Button type="button" onClick={handleConfirm}>
          {copy.confirmAndContinue}
        </Button>
        <Button type="button" variant="secondary" onClick={onOpenManualForm}>
          {copy.editInManual}
        </Button>
      </div>
    </div>
  );
}
