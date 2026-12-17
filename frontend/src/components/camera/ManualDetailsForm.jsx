import { useState } from "react";
import { CAMERA_COPY } from "../../utils/cameraCopy";
import { Button } from "../common";

export function ManualDetailsForm({
  language = "en",
  initialValues,
  isSubmitting = false,
  onSubmitManual,
  onBack,
}) {
  const copy = CAMERA_COPY[language] || CAMERA_COPY.en;
  const [values, setValues] = useState(() => ({
    full_name: initialValues?.full_name || "",
    organization: initialValues?.organization || "",
    host_name: initialValues?.host_name || "",
    purpose: initialValues?.purpose || "",
    phone: initialValues?.phone || "",
    email: initialValues?.email || "",
  }));
  const [dataConsent, setDataConsent] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    setError("");
    if (!values.full_name.trim() || !values.host_name.trim() || !values.purpose.trim()) {
      setError("Full name, host name, and visit purpose are required.");
      return;
    }
    if (!values.phone.trim() && !values.email.trim()) {
      setError("Please enter either a phone number or an email address.");
      return;
    }
    if (!dataConsent) {
      setError("Explicit data-processing consent is required before saving.");
      return;
    }
    onSubmitManual?.({
      ...values,
      data_processing_consent: true,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <h3 className="text-lg font-bold text-slate-900">{copy.manualFormTitle}</h3>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold text-slate-800">
          Full Name *
          <input
            type="text"
            value={values.full_name}
            onChange={(e) => setValues((p) => ({ ...p, full_name: e.target.value }))}
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
          />
        </label>

        <label className="block text-sm font-semibold text-slate-800">
          Organization
          <input
            type="text"
            value={values.organization}
            onChange={(e) => setValues((p) => ({ ...p, organization: e.target.value }))}
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
          />
        </label>

        <label className="block text-sm font-semibold text-slate-800">
          Whom are you meeting? *
          <input
            type="text"
            value={values.host_name}
            onChange={(e) => setValues((p) => ({ ...p, host_name: e.target.value }))}
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
          />
        </label>

        <label className="block text-sm font-semibold text-slate-800">
          Purpose of Visit *
          <input
            type="text"
            value={values.purpose}
            onChange={(e) => setValues((p) => ({ ...p, purpose: e.target.value }))}
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
          />
        </label>

        <label className="block text-sm font-semibold text-slate-800">
          Phone Number
          <input
            type="tel"
            value={values.phone}
            onChange={(e) => setValues((p) => ({ ...p, phone: e.target.value }))}
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
          />
        </label>

        <label className="block text-sm font-semibold text-slate-800">
          Email Address
          <input
            type="email"
            value={values.email}
            onChange={(e) => setValues((p) => ({ ...p, email: e.target.value }))}
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
          />
        </label>
      </div>

      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-900">
        <input
          type="checkbox"
          checked={dataConsent}
          onChange={(e) => setDataConsent(e.target.checked)}
          className="mt-1 h-4 w-4 rounded border-slate-300"
        />
        <span>{copy.dataConsentCheckbox}</span>
      </label>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={isSubmitting} className="min-h-[48px] px-6">
          {copy.submitConfirmedBtn}
        </Button>
        {onBack && (
          <Button type="button" variant="secondary" onClick={onBack} className="min-h-[48px]">
            Back
          </Button>
        )}
      </div>
    </form>
  );
}
