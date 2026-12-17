import { useState } from "react";
import { STEP_PROMPTS, UI_COPY, validateManualForm } from "../../utils/voicePrompts";
import { Button } from "../common";

export function ManualFallbackForm({
  initialData,
  initialConsents,
  language = "en",
  isSubmitting = false,
  submitError = "",
  onSubmit,
  onSwitchToVoice,
}) {
  const copy = UI_COPY[language] || UI_COPY.en;
  const prompts = STEP_PROMPTS[language] || STEP_PROMPTS.en;

  const [formData, setFormData] = useState({ ...initialData });
  const [consents, setConsents] = useState({ ...initialConsents });
  const [errors, setErrors] = useState({});

  const updateField = (key, value) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const validationErrors = validateManualForm(formData, consents, language);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length === 0) {
      onSubmit(formData, consents);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">{copy.manualFormTitle}</h3>
          <p className="mt-1 text-sm text-slate-600">{copy.manualFormSubtitle}</p>
        </div>
        {onSwitchToVoice && (
          <Button type="button" variant="secondary" onClick={onSwitchToVoice}>
            {copy.switchToVoice}
          </Button>
        )}
      </div>

      {(submitError || errors.contact) && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
        >
          {submitError || errors.contact}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="manual-full_name" className="mb-1 block text-xs font-semibold text-slate-700">
            {copy.fields.full_name} *
          </label>
          <input
            id="manual-full_name"
            type="text"
            value={formData.full_name}
            onChange={(e) => updateField("full_name", e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
          {errors.full_name && <p className="mt-1 text-xs text-rose-600">{errors.full_name}</p>}
        </div>

        <div>
          <label htmlFor="manual-organization" className="mb-1 block text-xs font-semibold text-slate-700">
            {copy.fields.organization}
          </label>
          <input
            id="manual-organization"
            type="text"
            value={formData.organization}
            onChange={(e) => updateField("organization", e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="manual-host_name" className="mb-1 block text-xs font-semibold text-slate-700">
            {copy.fields.host_name} *
          </label>
          <input
            id="manual-host_name"
            type="text"
            value={formData.host_name}
            onChange={(e) => updateField("host_name", e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
          {errors.host_name && <p className="mt-1 text-xs text-rose-600">{errors.host_name}</p>}
        </div>

        <div>
          <label htmlFor="manual-phone" className="mb-1 block text-xs font-semibold text-slate-700">
            {copy.fields.phone}
          </label>
          <input
            id="manual-phone"
            type="tel"
            value={formData.phone}
            onChange={(e) => updateField("phone", e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
          {errors.phone && <p className="mt-1 text-xs text-rose-600">{errors.phone}</p>}
        </div>

        <div>
          <label htmlFor="manual-email" className="mb-1 block text-xs font-semibold text-slate-700">
            {copy.fields.email}
          </label>
          <input
            id="manual-email"
            type="email"
            value={formData.email}
            onChange={(e) => updateField("email", e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
          {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email}</p>}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="manual-visit_purpose" className="mb-1 block text-xs font-semibold text-slate-700">
            {copy.fields.visit_purpose} *
          </label>
          <input
            id="manual-visit_purpose"
            type="text"
            value={formData.visit_purpose}
            onChange={(e) => updateField("visit_purpose", e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
          {errors.visit_purpose && (
            <p className="mt-1 text-xs text-rose-600">{errors.visit_purpose}</p>
          )}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="manual-follow_up_notes" className="mb-1 block text-xs font-semibold text-slate-700">
            {copy.fields.follow_up_notes}
          </label>
          <textarea
            id="manual-follow_up_notes"
            rows={2}
            value={formData.follow_up_notes}
            onChange={(e) => updateField("follow_up_notes", e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-6 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <label className="flex items-start gap-2.5 text-xs text-slate-800">
          <input
            type="checkbox"
            checked={consents.data_processing_consent}
            onChange={(e) =>
              setConsents((prev) => ({ ...prev, data_processing_consent: e.target.checked }))
            }
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
          />
          <span>
            <strong>* ({copy.requiredTag})</strong> {prompts.consent_data}
          </span>
        </label>
        {errors.data_processing_consent && (
          <p className="text-xs text-rose-600">{prompts.consent_data}</p>
        )}

        <label className="flex items-start gap-2.5 text-xs text-slate-800">
          <input
            type="checkbox"
            checked={consents.voice_processing_consent}
            onChange={(e) =>
              setConsents((prev) => ({ ...prev, voice_processing_consent: e.target.checked }))
            }
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
          />
          <span>
            <strong>({copy.optionalTag})</strong> {prompts.consent_voice}
          </span>
        </label>

        <label className="flex items-start gap-2.5 text-xs text-slate-800">
          <input
            type="checkbox"
            checked={consents.photo_consent}
            onChange={(e) =>
              setConsents((prev) => ({ ...prev, photo_consent: e.target.checked }))
            }
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
          />
          <span>
            <strong>({copy.optionalTag})</strong> {prompts.consent_photo}
          </span>
        </label>
      </div>

      <div className="mt-6">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? copy.submitting : copy.submitRegistration}
        </Button>
      </div>
    </form>
  );
}
