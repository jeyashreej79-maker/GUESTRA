import { fetchVisitorPdfBlob } from "../../../services/adminService";
import { Button, Card } from "../../common";
import { StatusBadge } from "../StatusBadge";

const FIELD_LABELS = {
  full_name: "Full Name",
  organization: "Organization",
  host_name: "Host Name",
  email: "Email Address",
  phone: "Phone Number",
  purpose: "Visit Purpose",
  follow_up_notes: "Follow-up Notes",
};

function formatDateTime(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

export function VisitorDetailScreen({
  detail,
  isLoading = false,
  onBack,
  onProceedToApprove,
  onProceedToReject,
}) {
  if (isLoading || !detail) {
    return (
      <Card title="Visitor Detail">
        <p className="text-sm text-slate-500">Loading visitor details...</p>
      </Card>
    );
  }

  const { visitor, visit, consent_status: consent, field_sources_resolved: sources = {}, gemini_extracted_fields: geminiFields = [] } = detail;

  const fieldValues = {
    full_name: visitor?.full_name || "—",
    organization: visitor?.organization || "—",
    host_name: visitor?.host_name || "—",
    email: visitor?.email || "—",
    phone: visitor?.phone || "—",
    purpose: visit?.purpose || "—",
    follow_up_notes: visit?.follow_up_notes || "—",
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="secondary" onClick={onBack}>
          Back to List
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => onProceedToApprove(detail)}
            disabled={!detail.can_approve}
          >
            Review & Approve Visitor
          </Button>
          <Button
            variant="secondary"
            className="border-rose-300 text-rose-700 hover:bg-rose-50"
            onClick={() => onProceedToReject(detail)}
            disabled={!detail.can_reject}
          >
            Reject Visitor
          </Button>
        </div>
      </div>

      {(detail.is_deleted_or_inactive || detail.is_expired) && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          Approval is blocked because this record is{" "}
          {detail.is_deleted_or_inactive ? `marked ${visitor?.status}` : "expired"}.
        </div>
      )}

      {detail.possible_duplicates?.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <p className="font-semibold">
            Possible Duplicate Profile(s) Detected ({detail.possible_duplicates.length})
          </p>
          <ul className="mt-1 list-disc pl-4">
            {detail.possible_duplicates.map((dup) => (
              <li key={dup.visitor_id}>
                {dup.full_name} ({dup.organization || "Independent"}) — matched on{" "}
                {dup.match_reasons.join(", ")}
              </li>
            ))}
          </ul>
        </div>
      )}

      <Card title="Visitor Detail & Field Provenance">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{visitor?.full_name}</h3>
            <p className="text-xs text-slate-500">
              Visitor ID: <span className="font-mono">{visitor?.id}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={visitor?.status} />
            {visit && <StatusBadge status={visit.status} />}
          </div>
        </div>

        {geminiFields.length > 0 && (
          <div className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-950">
            <span className="font-semibold">Gemini-Extracted Details:</span>{" "}
            {geminiFields.map((f) => FIELD_LABELS[f] || f).join(", ")}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {Object.entries(FIELD_LABELS).map(([key, label]) => {
            const src = sources[key] || "NOT_PROVIDED";
            const isGemini = src === "GEMINI_EXTRACTED" || src === "PDF_AI_EXTRACTED";
            return (
              <div
                key={key}
                className={`rounded-xl border p-3 ${
                  key === "purpose" || key === "follow_up_notes" ? "sm:col-span-2" : ""
                } ${isGemini ? "border-indigo-200 bg-indigo-50/40" : "border-slate-200 bg-slate-50"}`}
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600">{label}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      isGemini
                        ? "bg-indigo-100 text-indigo-900"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {isGemini ? "Gemini Extracted" : src}
                  </span>
                </div>
                <p className="text-sm text-slate-900">{fieldValues[key]}</p>
              </div>
            );
          })}
        </div>
      </Card>

      {(visitor?.has_pdf || visitor?.ai_extraction_approved || visit?.welcome_speech_text) && (
        <Card title="PDF Profile, Welcome Speech & Audio Preferences">
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div>
                <p className="font-semibold text-slate-900">
                  Uploaded PDF: {visitor?.pdf_document_name || "None"} ({visitor?.pdf_page_count || 0} page(s))
                </p>
                <p className="text-slate-600">
                  Admin Extraction Approval: <strong>{visitor?.ai_extraction_approved ? "Approved" : "Pending"}</strong> •
                  Arrival Status: <strong>{visit?.arrival_confirmed ? "Arrived" : "Scheduled / Pending"}</strong>
                </p>
              </div>
              {visitor?.has_pdf && (
                <Button
                  type="button"
                  variant="secondary"
                  className="px-3 py-1.5 text-xs"
                  onClick={async () => {
                    const blob = await fetchVisitorPdfBlob(visitor.id);
                    if (typeof URL.createObjectURL === "function") {
                      const url = URL.createObjectURL(blob);
                      window.open(url, "_blank", "noopener,noreferrer");
                    }
                  }}
                >
                  View Uploaded PDF
                </Button>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {[
                ["Job Role", visitor?.job_role],
                ["Current Designation", visitor?.current_designation],
                ["Current Position", visitor?.current_professional_position],
                ["LinkedIn Profile", visitor?.linkedin_profile],
                ["GitHub Profile", visitor?.github_profile],
                ["Educational Qualification", visitor?.educational_qualification],
                ["Skills & Specializations", visitor?.skills_specializations],
                ["Professional Experience", visitor?.professional_experience],
                ["Major Achievements", visitor?.major_achievements],
                ["Projects & Contributions", visitor?.projects_contributions],
                ["Awards & Certifications", visitor?.awards_certifications],
              ].map(([lbl, val]) => (
                <div key={lbl} className="rounded-xl border border-slate-200 bg-white p-2.5">
                  <p className="text-[11px] font-semibold text-slate-500">{lbl}</p>
                  <p className="mt-0.5 text-slate-900">{val || "Not Available"}</p>
                </div>
              ))}
            </div>

            {visit?.welcome_speech_text && (
              <div className="rounded-xl border border-blue-900/15 bg-blue-50/40 p-3">
                <p className="font-semibold text-slate-900">
                  Approved Welcome Speech ({(visit.audio_preferences?.language || "en").toUpperCase()})
                </p>
                <p className="mt-1 whitespace-pre-wrap text-slate-800">{visit.welcome_speech_text}</p>
              </div>
            )}
          </div>
        </Card>
      )}

      <Card title="Consent Status Before Approval">
        <div className="grid gap-3 text-xs sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-3">
            <span className="text-slate-500">Data Processing</span>
            <p className="mt-1 font-bold text-slate-900">
              {consent?.data_processing_consent ? "Granted" : "Missing"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <span className="text-slate-500">Voice Processing</span>
            <p className="mt-1 font-bold text-slate-900">
              {consent?.voice_processing_consent ? "Granted" : "Not Granted"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <span className="text-slate-500">Photo Capture</span>
            <p className="mt-1 font-bold text-slate-900">
              {consent?.photo_consent ? "Granted" : "Not Granted"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <span className="text-slate-500">Version & Timestamp</span>
            <p className="mt-1 font-semibold text-slate-900">
              {consent?.consent_text_version || "—"} • {formatDateTime(consent?.consent_timestamp)}
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
