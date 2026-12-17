import { KIOSK_COPY } from "../../utils/kioskCopy";
import { StatusBadge } from "../admin/StatusBadge";
import { Button } from "../common";

export function RegistrationSuccessScreen({
  language = "en",
  registrationResult,
  onViewQrPass,
  onRegisterAnother,
}) {
  const copy = KIOSK_COPY[language] || KIOSK_COPY.en;
  const visitor = registrationResult?.visitor || {};
  const visit = registrationResult?.visit || {};
  const qrPass = registrationResult?.qr_pass || null;
  const hasActiveQr = Boolean(qrPass?.secure_token);

  return (
    <div className="space-y-6 rounded-3xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="space-y-2">
        <span className="inline-flex rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-900">
          {copy.labBadge}
        </span>
        <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">{copy.successTitle}</h2>
        <p className="text-base text-slate-600">{copy.successSubtitle}</p>
      </div>

      <dl className="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:grid-cols-2">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {copy.visitorRefLabel}
          </dt>
          <dd className="mt-1 break-all font-mono text-sm font-bold text-slate-900">
            {visitor.id || visit.id || "—"}
          </dd>
        </div>

        <div>
          <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {copy.visitStatusLabel}
          </dt>
          <dd className="mt-1">
            <StatusBadge status={visit.status || "PENDING"} />
          </dd>
        </div>
      </dl>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">{copy.qrPassTitle}</h3>
            <p className="mt-1 text-sm text-slate-700">
              {hasActiveQr ? copy.qrReadyNote : copy.qrPendingNote}
            </p>
          </div>
          <Button
            type="button"
            onClick={onViewQrPass}
            className="min-h-[48px] px-5 text-sm font-semibold"
          >
            {copy.viewQrPassButton}
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-base font-bold text-slate-900">{copy.checkInInstructionsTitle}</h3>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-700">
          {copy.checkInInstructions.map((stepText) => (
            <li key={stepText}>{stepText}</li>
          ))}
        </ol>
      </div>

      <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
        <p className="font-bold">{copy.supportContactTitle}</p>
        <p className="mt-1">{copy.supportContactText}</p>
      </div>

      <div className="pt-2">
        <Button
          type="button"
          variant="secondary"
          onClick={onRegisterAnother}
          className="min-h-[52px] px-6 text-base"
        >
          {copy.registerAnotherGuest}
        </Button>
      </div>
    </div>
  );
}
