import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { StatusBadge } from "../components/admin/StatusBadge";
import { Button, Card } from "../components/common";
import { LanguageSelector } from "../components/voice";
import {
  createConsent,
  createDataRequest,
  getConsentHistory,
  withdrawConsent,
} from "../services/privacyService";
import { LANGUAGES } from "../types/voiceAssistant";
import { STEP_PROMPTS, UI_COPY } from "../utils/voicePrompts";

const PRIVACY_COPY = {
  [LANGUAGES.EN]: {
    title: "Guest Privacy & Consent Center",
    subtitle:
      "Review your consent history, update or withdraw permissions, or submit a data correction or deletion request.",
    visitorIdLabel: "Visitor Reference Number (UUID)",
    visitorIdPlaceholder: "Paste your Visitor Reference ID...",
    lookupButton: "Load Consent Record",
    activeSummaryTitle: "Current Consent Status",
    dataLabel: "Data Processing",
    voiceLabel: "Voice Processing",
    photoLabel: "Photo Capture",
    granted: "Granted",
    notGranted: "Not Granted",
    updateConsentTitle: "Record New Consent Preferences",
    updateConsentNote:
      "All checkboxes below start unchecked by default. Each consent purpose is separate.",
    saveConsentButton: "Save Explicit Consent",
    withdrawTitle: "Withdraw Consent",
    withdrawNote:
      "Select the consent type(s) you wish to withdraw. Withdrawing data-processing consent marks your profile for deletion.",
    withdrawDataOption: "Withdraw Data-Processing Consent",
    withdrawVoiceOption: "Withdraw Voice-Processing Consent",
    withdrawPhotoOption: "Withdraw Photo-Capture Consent",
    withdrawReasonLabel: "Reason (optional)",
    withdrawButton: "Withdraw Selected Consent",
    dataRequestTitle: "Request Data Correction or Deletion",
    requestTypeLabel: "Request Type",
    requestReasonLabel: "Details / Correction or Deletion Reason",
    requestReasonPlaceholder: "Describe what needs to be corrected or deleted...",
    submitRequestButton: "Submit Data Request",
    historyTitle: "Consent History",
    requestsTitle: "Your Submitted Data Requests",
    noHistory: "No consent records found for this visitor.",
    noRequests: "No data requests submitted yet.",
    backToKiosk: "Back to Guest Kiosk",
    consentSavedMsg: "Consent preferences saved with timestamp and version.",
    consentWithdrawnMsg: "Selected consent has been withdrawn and logged.",
    requestSubmittedMsg: "Your data request has been submitted for review.",
  },
  [LANGUAGES.TA]: {
    title: "விருந்தினர் தனியுரிமை மற்றும் ஒப்புதல் மையம்",
    subtitle:
      "உங்கள் ஒப்புதல் வரலாற்றைப் பார்க்கவும், அனுமதிகளைத் திரும்பப் பெறவும், அல்லது தரவு திருத்தம் / நீக்கம் கோரவும்.",
    visitorIdLabel: "விருந்தினர் குறிப்பு எண் (UUID)",
    visitorIdPlaceholder: "உங்கள் விருந்தினர் குறிப்பு எண்ணை உள்ளிடவும்...",
    lookupButton: "விவரங்களைக் காண்",
    activeSummaryTitle: "தற்போதைய ஒப்புதல் நிலை",
    dataLabel: "தரவு செயலாக்கம்",
    voiceLabel: "குரல் செயலாக்கம்",
    photoLabel: "புகைப்பட ஒப்புதல்",
    granted: "வழங்கப்பட்டது",
    notGranted: "வழங்கப்படவில்லை",
    updateConsentTitle: "புதிய ஒப்புதல் விருப்பங்களைப் பதிவு செய்",
    updateConsentNote:
      "கீழே உள்ள தேர்வுப் பெட்டிகள் முன்னிருப்பாகத் தேர்ந்தெடுக்கப்படாதவை. ஒவ்வொரு ஒப்புதலும் தனித்தனியானது.",
    saveConsentButton: "ஒப்புதலைச் சேமி",
    withdrawTitle: "ஒப்புதலைத் திரும்பப் பெறு",
    withdrawNote:
      "திரும்பப் பெற விரும்பும் ஒப்புதல்களைத் தேர்ந்தெடுக்கவும். தரவு செயலாக்க ஒப்புதலைத் திரும்பப் பெற்றால் உங்கள் விவரம் நீக்கத்திற்காகக் குறிக்கப்படும்.",
    withdrawDataOption: "தரவு செயலாக்க ஒப்புதலைத் திரும்பப் பெறு",
    withdrawVoiceOption: "குரல் செயலாக்க ஒப்புதலைத் திரும்பப் பெறு",
    withdrawPhotoOption: "புகைப்பட ஒப்புதலைத் திரும்பப் பெறு",
    withdrawReasonLabel: "காரணம் (விருப்பம்)",
    withdrawButton: "தேர்ந்தெடுத்த ஒப்புதலைத் திரும்பப் பெறு",
    dataRequestTitle: "தரவு திருத்தம் அல்லது நீக்கம் கோரு",
    requestTypeLabel: "கோரிக்கை வகை",
    requestReasonLabel: "விவரம் / திருத்தம் அல்லது நீக்கக் காரணம்",
    requestReasonPlaceholder: "திருத்த அல்லது நீக்க வேண்டிய விவரங்களைக் குறிப்பிடவும்...",
    submitRequestButton: "தரவு கோரிக்கையைச் சமர்ப்பி",
    historyTitle: "ஒப்புதல் வரலாறு",
    requestsTitle: "உங்கள் தரவு கோரிக்கைகள்",
    noHistory: "இந்த விருந்தினருக்கு ஒப்புதல் பதிவுகள் இல்லை.",
    noRequests: "தரவு கோரிக்கைகள் எதுவும் சமர்ப்பிக்கப்படவில்லை.",
    backToKiosk: "விருந்தினர் முகப்புக்குத் திரும்பு",
    consentSavedMsg: "ஒப்புதல் விருப்பங்கள் நேரமுத்திரை மற்றும் பதிப்புடன் சேமிக்கப்பட்டன.",
    consentWithdrawnMsg: "தேர்ந்தெடுத்த ஒப்புதல் திரும்பப் பெறப்பட்டு பதிவு செய்யப்பட்டது.",
    requestSubmittedMsg: "உங்கள் தரவு கோரிக்கை மதிப்பாய்வுக்காகச் சமர்ப்பிக்கப்பட்டது.",
  },
};

function formatDateTime(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

export function PrivacyPortalPage() {
  const [searchParams] = useSearchParams();
  const initialVisitorId = searchParams.get("visitor") || "";

  const [language, setLanguage] = useState(LANGUAGES.EN);
  const copy = PRIVACY_COPY[language] || PRIVACY_COPY.en;
  const uiCopy = UI_COPY[language] || UI_COPY.en;
  const prompts = STEP_PROMPTS[language] || STEP_PROMPTS.en;

  const [visitorIdInput, setVisitorIdInput] = useState(initialVisitorId);
  const [record, setRecord] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  // Unchecked by default — never preselected.
  const [newDataConsent, setNewDataConsent] = useState(false);
  const [newVoiceConsent, setNewVoiceConsent] = useState(false);
  const [newPhotoConsent, setNewPhotoConsent] = useState(false);

  const [withdrawData, setWithdrawData] = useState(false);
  const [withdrawVoice, setWithdrawVoice] = useState(false);
  const [withdrawPhoto, setWithdrawPhoto] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState("");

  const [requestType, setRequestType] = useState("CORRECTION");
  const [requestReason, setRequestReason] = useState("");

  const loadVisitorPrivacy = useCallback(async (targetId) => {
    const trimmed = (targetId || "").trim();
    if (!trimmed) return;
    setIsLoading(true);
    setErrorMessage("");
    try {
      const data = await getConsentHistory(trimmed);
      setRecord(data);
    } catch (err) {
      setRecord(null);
      setErrorMessage(
        err?.response?.data?.detail || "Could not locate consent records for that reference ID."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialVisitorId) {
      loadVisitorPrivacy(initialVisitorId);
    }
  }, [initialVisitorId, loadVisitorPrivacy]);

  const handleSaveConsent = async (e) => {
    e.preventDefault();
    if (!record?.visitor_id) return;
    setErrorMessage("");
    setStatusMessage("");
    if (!newDataConsent) {
      setErrorMessage(prompts.consent_data);
      return;
    }
    setIsMutating(true);
    try {
      await createConsent({
        visitorId: record.visitor_id,
        dataProcessingConsent: newDataConsent,
        voiceProcessingConsent: newVoiceConsent,
        photoConsent: newPhotoConsent,
        consentTextVersion: `v1.0-${language}`,
      });
      setNewDataConsent(false);
      setNewVoiceConsent(false);
      setNewPhotoConsent(false);
      setStatusMessage(copy.consentSavedMsg);
      await loadVisitorPrivacy(record.visitor_id);
    } catch (err) {
      const detail =
        err?.response?.data?.detail ||
        Object.values(err?.response?.data || {}).flat().join(" ") ||
        "Could not save consent.";
      setErrorMessage(detail);
    } finally {
      setIsMutating(false);
    }
  };

  const handleWithdraw = async (e) => {
    e.preventDefault();
    if (!record?.visitor_id) return;
    const types = [];
    if (withdrawData) types.push("data_processing");
    if (withdrawVoice) types.push("voice_processing");
    if (withdrawPhoto) types.push("photo");

    setErrorMessage("");
    setStatusMessage("");
    if (types.length === 0) {
      setErrorMessage("Select at least one consent type to withdraw.");
      return;
    }

    setIsMutating(true);
    try {
      await withdrawConsent(record.visitor_id, {
        consentTypes: types,
        reason: withdrawReason,
      });
      setWithdrawData(false);
      setWithdrawVoice(false);
      setWithdrawPhoto(false);
      setWithdrawReason("");
      setStatusMessage(copy.consentWithdrawnMsg);
      await loadVisitorPrivacy(record.visitor_id);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Could not withdraw consent.");
    } finally {
      setIsMutating(false);
    }
  };

  const handleSubmitDataRequest = async (e) => {
    e.preventDefault();
    if (!record?.visitor_id) return;
    setErrorMessage("");
    setStatusMessage("");
    if (!requestReason.trim()) {
      setErrorMessage("Please enter details for your data request.");
      return;
    }
    setIsMutating(true);
    try {
      await createDataRequest({
        visitorId: record.visitor_id,
        requestType,
        reason: requestReason.trim(),
      });
      setRequestReason("");
      setStatusMessage(copy.requestSubmittedMsg);
      await loadVisitorPrivacy(record.visitor_id);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Could not submit data request.");
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{copy.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{copy.subtitle}</p>
        </div>
        <div className="flex items-center gap-3">
          <LanguageSelector language={language} onChange={setLanguage} />
          <Link to="/" className="text-xs font-semibold text-slate-700 underline">
            {copy.backToKiosk}
          </Link>
        </div>
      </div>

      {errorMessage && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {errorMessage}
        </div>
      )}

      {statusMessage && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          {statusMessage}
        </div>
      )}

      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadVisitorPrivacy(visitorIdInput);
          }}
          className="flex flex-wrap items-end gap-3"
        >
          <div className="min-w-[240px] flex-1">
            <label htmlFor="privacy-visitor-id" className="mb-1 block text-xs font-semibold text-slate-700">
              {copy.visitorIdLabel}
            </label>
            <input
              id="privacy-visitor-id"
              type="text"
              value={visitorIdInput}
              onChange={(e) => setVisitorIdInput(e.target.value)}
              placeholder={copy.visitorIdPlaceholder}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm"
            />
          </div>
          <Button type="submit" disabled={isLoading || !visitorIdInput.trim()}>
            {isLoading ? "Loading..." : copy.lookupButton}
          </Button>
        </form>
      </Card>

      {record && (
        <>
          <Card title={copy.activeSummaryTitle}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono text-slate-600">{record.visitor_id}</span>
              <StatusBadge status={record.visitor_status} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-slate-50 p-3 text-xs">
                <span className="text-slate-500">{copy.dataLabel}</span>
                <p className="mt-1 font-bold text-slate-900">
                  {record.data_processing_consent ? copy.granted : copy.notGranted}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 text-xs">
                <span className="text-slate-500">{copy.voiceLabel}</span>
                <p className="mt-1 font-bold text-slate-900">
                  {record.voice_processing_consent ? copy.granted : copy.notGranted}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 text-xs">
                <span className="text-slate-500">{copy.photoLabel}</span>
                <p className="mt-1 font-bold text-slate-900">
                  {record.photo_consent ? copy.granted : copy.notGranted}
                </p>
              </div>
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title={copy.updateConsentTitle}>
              <p className="mb-4 text-xs text-slate-600">{copy.updateConsentNote}</p>
              <form onSubmit={handleSaveConsent} className="space-y-3">
                <label className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-800">
                  <input
                    type="checkbox"
                    checked={newDataConsent}
                    onChange={(e) => setNewDataConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300"
                  />
                  <span>
                    <strong>* ({uiCopy.requiredTag})</strong> {prompts.consent_data}
                  </span>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-800">
                  <input
                    type="checkbox"
                    checked={newVoiceConsent}
                    onChange={(e) => setNewVoiceConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300"
                  />
                  <span>
                    <strong>({uiCopy.optionalTag})</strong> {prompts.consent_voice}
                  </span>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-800">
                  <input
                    type="checkbox"
                    checked={newPhotoConsent}
                    onChange={(e) => setNewPhotoConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300"
                  />
                  <span>
                    <strong>({uiCopy.optionalTag})</strong> {prompts.consent_photo}
                  </span>
                </label>

                <Button type="submit" disabled={isMutating}>
                  {copy.saveConsentButton}
                </Button>
              </form>
            </Card>

            <Card title={copy.withdrawTitle}>
              <p className="mb-4 text-xs text-slate-600">{copy.withdrawNote}</p>
              <form onSubmit={handleWithdraw} className="space-y-3">
                <label className="flex items-center gap-2.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-800">
                  <input
                    type="checkbox"
                    checked={withdrawData}
                    onChange={(e) => setWithdrawData(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>{copy.withdrawDataOption}</span>
                </label>
                <label className="flex items-center gap-2.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-800">
                  <input
                    type="checkbox"
                    checked={withdrawVoice}
                    onChange={(e) => setWithdrawVoice(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>{copy.withdrawVoiceOption}</span>
                </label>
                <label className="flex items-center gap-2.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-800">
                  <input
                    type="checkbox"
                    checked={withdrawPhoto}
                    onChange={(e) => setWithdrawPhoto(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>{copy.withdrawPhotoOption}</span>
                </label>

                <div>
                  <label htmlFor="withdraw-reason" className="mb-1 block text-xs font-medium text-slate-600">
                    {copy.withdrawReasonLabel}
                  </label>
                  <input
                    id="withdraw-reason"
                    type="text"
                    value={withdrawReason}
                    onChange={(e) => setWithdrawReason(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <Button
                  type="submit"
                  variant="secondary"
                  disabled={isMutating}
                  className="border-rose-300 text-rose-700 hover:bg-rose-50"
                >
                  {copy.withdrawButton}
                </Button>
              </form>
            </Card>
          </div>

          <Card title={copy.dataRequestTitle}>
            <form onSubmit={handleSubmitDataRequest} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="data-request-type" className="mb-1 block text-xs font-semibold text-slate-700">
                    {copy.requestTypeLabel}
                  </label>
                  <select
                    id="data-request-type"
                    value={requestType}
                    onChange={(e) => setRequestType(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="CORRECTION">Data Correction</option>
                    <option value="DELETION">Data Deletion</option>
                    <option value="ACCESS_EXPORT">Data Access Export</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="data-request-reason" className="mb-1 block text-xs font-semibold text-slate-700">
                    {copy.requestReasonLabel}
                  </label>
                  <input
                    id="data-request-reason"
                    type="text"
                    value={requestReason}
                    onChange={(e) => setRequestReason(e.target.value)}
                    placeholder={copy.requestReasonPlaceholder}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <Button type="submit" disabled={isMutating}>
                {copy.submitRequestButton}
              </Button>
            </form>
          </Card>

          <Card title={copy.historyTitle}>
            {record.history?.length === 0 ? (
              <p className="text-sm text-slate-500">{copy.noHistory}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Timestamp</th>
                      <th className="py-2 pr-3 font-medium">Version</th>
                      <th className="py-2 pr-3 font-medium">Data</th>
                      <th className="py-2 pr-3 font-medium">Voice</th>
                      <th className="py-2 pr-3 font-medium">Photo</th>
                      <th className="py-2 pr-3 font-medium">Withdrawn At</th>
                      <th className="py-2 font-medium">State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {record.history.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 pr-3 text-slate-700">
                          {formatDateTime(item.consent_timestamp)}
                        </td>
                        <td className="py-2 pr-3 font-mono text-slate-600">
                          {item.consent_text_version}
                        </td>
                        <td className="py-2 pr-3">{item.data_processing_consent ? "Yes" : "No"}</td>
                        <td className="py-2 pr-3">{item.voice_processing_consent ? "Yes" : "No"}</td>
                        <td className="py-2 pr-3">{item.photo_consent ? "Yes" : "No"}</td>
                        <td className="py-2 pr-3 text-slate-600">
                          {formatDateTime(item.withdrawn_at)}
                        </td>
                        <td className="py-2">
                          <StatusBadge status={item.is_active ? "ACTIVE" : "CANCELLED"} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title={copy.requestsTitle}>
            {record.data_requests?.length === 0 ? (
              <p className="text-sm text-slate-500">{copy.noRequests}</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-xs">
                {record.data_requests.map((req) => (
                  <li key={req.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-semibold text-slate-900">{req.request_type}</p>
                      <p className="text-slate-600">{req.reason}</p>
                    </div>
                    <StatusBadge status={req.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </section>
  );
}
