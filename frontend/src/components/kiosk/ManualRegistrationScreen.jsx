import { useState } from "react";
import { extractVisitorDetails } from "../../services/visitorService";
import { INITIAL_FORM_DATA, PROFILE_SOURCES } from "../../types/voiceAssistant";
import { KIOSK_COPY } from "../../utils/kioskCopy";
import { EMAIL_REGEX, PHONE_REGEX, UI_COPY } from "../../utils/voicePrompts";
import { Button } from "../common";

export function ManualRegistrationScreen({
  language = "en",
  initialFormData,
  initialFieldSources,
  onContinueToReview,
  onSwitchToVoice,
  onBack,
}) {
  const kioskCopy = KIOSK_COPY[language] || KIOSK_COPY.en;
  const copy = UI_COPY[language] || UI_COPY.en;

  const [formData, setFormData] = useState(() => ({
    ...INITIAL_FORM_DATA,
    ...(initialFormData || {}),
  }));
  const [fieldSources, setFieldSources] = useState(() => ({
    ...(initialFieldSources || {}),
  }));
  const [errors, setErrors] = useState({});
  const [isEnriching, setIsEnriching] = useState(false);

  const updateField = (key, value) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
    setFieldSources((prev) => ({ ...prev, [key]: PROFILE_SOURCES.GUEST_TYPED }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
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
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    const nextData = { ...formData };
    const nextSources = { ...fieldSources };
    for (const [k, v] of Object.entries(nextData)) {
      if (v && String(v).trim() && !nextSources[k]) {
        nextSources[k] = PROFILE_SOURCES.GUEST_TYPED;
      }
    }

    // If follow-up notes or purpose are descriptive and optional fields are blank, ask Gemini for non-overwriting suggestions.
    const combinedText = `${nextData.visit_purpose} ${nextData.follow_up_notes || ""}`.trim();
    if ((!nextData.organization || !nextData.email || !nextData.phone) && combinedText.split(/\s+/).length >= 4) {
      setIsEnriching(true);
      try {
        const aiResult = await extractVisitorDetails({
          text: combinedText,
          language,
          inputSource: PROFILE_SOURCES.GEMINI_EXTRACTED,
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
        // Proceed smoothly with guest-typed details if AI helper is unavailable.
      } finally {
        setIsEnriching(false);
      }
    }

    onContinueToReview({
      formData: nextData,
      fieldSources: nextSources,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{kioskCopy.manualScreenTitle}</h2>
          <p className="mt-1 text-base text-slate-600">{kioskCopy.manualScreenSubtitle}</p>
        </div>
        <Button type="button" variant="secondary" onClick={onSwitchToVoice} className="min-h-[44px]">
          {kioskCopy.switchToVoiceMode}
        </Button>
      </div>

      {errors.contact && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {errors.contact}
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="kiosk-full_name" className="mb-1.5 block text-sm font-semibold text-slate-800">
            {copy.fields.full_name} *
          </label>
          <input
            id="kiosk-full_name"
            type="text"
            value={formData.full_name}
            onChange={(e) => updateField("full_name", e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-slate-300 px-4 py-2.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
          />
          {errors.full_name && <p className="mt-1 text-xs text-rose-600">{errors.full_name}</p>}
        </div>

        <div>
          <label htmlFor="kiosk-organization" className="mb-1.5 block text-sm font-semibold text-slate-800">
            {copy.fields.organization}
          </label>
          <input
            id="kiosk-organization"
            type="text"
            value={formData.organization}
            onChange={(e) => updateField("organization", e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-slate-300 px-4 py-2.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="kiosk-host_name" className="mb-1.5 block text-sm font-semibold text-slate-800">
            {copy.fields.host_name} *
          </label>
          <input
            id="kiosk-host_name"
            type="text"
            value={formData.host_name}
            onChange={(e) => updateField("host_name", e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-slate-300 px-4 py-2.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
          />
          {errors.host_name && <p className="mt-1 text-xs text-rose-600">{errors.host_name}</p>}
        </div>

        <div>
          <label htmlFor="kiosk-phone" className="mb-1.5 block text-sm font-semibold text-slate-800">
            {copy.fields.phone}
          </label>
          <input
            id="kiosk-phone"
            type="tel"
            value={formData.phone}
            onChange={(e) => updateField("phone", e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-slate-300 px-4 py-2.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
          />
          {errors.phone && <p className="mt-1 text-xs text-rose-600">{errors.phone}</p>}
        </div>

        <div>
          <label htmlFor="kiosk-email" className="mb-1.5 block text-sm font-semibold text-slate-800">
            {copy.fields.email}
          </label>
          <input
            id="kiosk-email"
            type="email"
            value={formData.email}
            onChange={(e) => updateField("email", e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-slate-300 px-4 py-2.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
          />
          {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email}</p>}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="kiosk-visit_purpose" className="mb-1.5 block text-sm font-semibold text-slate-800">
            {copy.fields.visit_purpose} *
          </label>
          <input
            id="kiosk-visit_purpose"
            type="text"
            value={formData.visit_purpose}
            onChange={(e) => updateField("visit_purpose", e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-slate-300 px-4 py-2.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
          />
          {errors.visit_purpose && (
            <p className="mt-1 text-xs text-rose-600">{errors.visit_purpose}</p>
          )}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="kiosk-follow_up_notes" className="mb-1.5 block text-sm font-semibold text-slate-800">
            {copy.fields.follow_up_notes}
          </label>
          <textarea
            id="kiosk-follow_up_notes"
            rows={2}
            value={formData.follow_up_notes}
            onChange={(e) => updateField("follow_up_notes", e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <Button type="button" variant="secondary" onClick={onBack} className="min-h-[52px] px-6 text-base">
          {kioskCopy.backButton}
        </Button>
        <Button type="submit" disabled={isEnriching} className="min-h-[52px] px-8 text-base">
          {kioskCopy.continueToReview}
        </Button>
      </div>
    </form>
  );
}
