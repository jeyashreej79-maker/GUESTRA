import { useState } from "react";
import { CAMERA_COPY } from "../../utils/cameraCopy";
import { Button } from "../common";

export function GuestConfirmationPanel({
  language = "en",
  initialValues,
  isSubmitting = false,
  hasTemporaryImage = false,
  onConfirmSubmit,
  onRetake,
  onSwitchManual,
}) {
  const copy = CAMERA_COPY[language] || CAMERA_COPY.en;
  const [values, setValues] = useState(() => ({
    full_name: initialValues?.full_name || "",
    organization: initialValues?.organization || "",
    host_name: initialValues?.host_name || "",
    purpose: initialValues?.purpose || "",
    phone: initialValues?.phone || "",
    email: initialValues?.email || "",
    follow_up_notes: initialValues?.follow_up_notes || "",
  }));
  const [guestConfirmed, setGuestConfirmed] = useState(false);
  const [dataConsent, setDataConsent] = useState(false);
  const [validationError, setValidationError] = useState("");

  const handleField = (key, value) => {
    setValidationError("");
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setValidationError("");

    if (!values.full_name.trim() || !values.host_name.trim() || !values.purpose.trim()) {
      setValidationError("Full name, host name, and visit purpose are required.");
      return;
    }
    if (!values.phone.trim() && !values.email.trim()) {
      setValidationError("Please provide at least a phone number or an email address.");
      return;
    }
    if (!guestConfirmed) {
      setValidationError("Please confirm that the details above are accurate before saving.");
      return;
    }
    if (!dataConsent) {
      setValidationError(
        "Explicit data-processing consent is required before storing visitor details."
      );
      return;
    }

    onConfirmSubmit?.({
      ...values,
      guest_confirmed: true,
      data_processing_consent: true,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <h3 className="text-lg font-bold text-slate-900">{copy.confirmPanelTitle}</h3>

      {validationError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          {validationError}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-semibold text-slate-800">
            Full Name *
            <input
              type="text"
              value={values.full_name}
              onChange={(e) => handleField("full_name", e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </label>
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-800">
            Organization
            <input
              type="text"
              value={values.organization}
              onChange={(e) => handleField("organization", e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </label>
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-800">
            Whom are you meeting? *
            <input
              type="text"
              value={values.host_name}
              onChange={(e) => handleField("host_name", e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </label>
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-800">
            Purpose of Visit *
            <input
              type="text"
              value={values.purpose}
              onChange={(e) => handleField("purpose", e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </label>
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-800">
            Phone Number
            <input
              type="tel"
              value={values.phone}
              onChange={(e) => handleField("phone", e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </label>
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-800">
            Email Address
            <input
              type="email"
              value={values.email}
              onChange={(e) => handleField("email", e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </label>
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-900">
          <input
            type="checkbox"
            checked={guestConfirmed}
            onChange={(e) => {
              setValidationError("");
              setGuestConfirmed(e.target.checked);
            }}
            className="mt-1 h-4 w-4 rounded border-slate-300"
          />
          <span>{copy.confirmCheckbox}</span>
        </label>

        <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-900">
          <input
            type="checkbox"
            checked={dataConsent}
            onChange={(e) => {
              setValidationError("");
              setDataConsent(e.target.checked);
            }}
            className="mt-1 h-4 w-4 rounded border-slate-300"
          />
          <span>{copy.dataConsentCheckbox}</span>
        </label>
      </div>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={isSubmitting} className="min-h-[48px] px-6">
          {copy.submitConfirmedBtn}
        </Button>

        {onRetake && (
          <Button type="button" variant="secondary" onClick={onRetake} className="min-h-[48px]">
            {hasTemporaryImage ? copy.retakeBtn : "Retake Photo"}
          </Button>
        )}

        {onSwitchManual && (
          <Button type="button" variant="secondary" onClick={onSwitchManual} className="min-h-[48px]">
            {copy.switchManualBtn}
          </Button>
        )}
      </div>
    </form>
  );
}
