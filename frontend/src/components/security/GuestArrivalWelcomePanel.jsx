import { useEffect, useState } from "react";
import { markWelcomePlayed } from "../../services/adminService";
import { fetchVisitorPhotoBlob } from "../../services/photoService";
import { LANGUAGES } from "../../types/voiceAssistant";
import { SynchronizedWelcomePlayer } from "../pdf";

const ARRIVAL_PROFILE_ITEMS = [
  { key: "job_role", label: "Job Role" },
  { key: "current_designation", label: "Current Designation" },
  { key: "organization", label: "Company / Organization" },
  { key: "current_professional_position", label: "Current Professional Position" },
  { key: "email", label: "Email Address" },
  { key: "linkedin_profile", label: "LinkedIn Profile" },
  { key: "github_profile", label: "GitHub Profile" },
  { key: "professional_experience", label: "Professional Experience" },
  { key: "major_achievements", label: "Major Achievements" },
  { key: "skills_specializations", label: "Skills & Specializations" },
  { key: "projects_contributions", label: "Projects & Contributions" },
  { key: "educational_qualification", label: "Educational Qualification" },
  { key: "awards_certifications", label: "Awards & Certifications" },
];

/**
 * Reception Guest Arrival Welcome Screen.
 * - Displays authorized guest photo ONLY when photo_consent is true (never facial recognition).
 * - Displays extracted & admin-approved professional profile details.
 * - Automatically plays and synchronizes the personalized welcome introduction.
 */
export function GuestArrivalWelcomePanel({ arrivalProfile }) {
  const [photoUrl, setPhotoUrl] = useState("");
  const [playbackLanguage, setPlaybackLanguage] = useState(
    arrivalProfile?.audio_preferences?.language || LANGUAGES.EN
  );
  const [playbackRate, setPlaybackRate] = useState(
    Number(arrivalProfile?.audio_preferences?.rate) || 0.96
  );
  const [playbackVoiceURI, setPlaybackVoiceURI] = useState(
    arrivalProfile?.audio_preferences?.voice_uri || ""
  );
  const [welcomeLogged, setWelcomeLogged] = useState(false);

  useEffect(() => {
    setPlaybackLanguage(arrivalProfile?.audio_preferences?.language || LANGUAGES.EN);
    setPlaybackRate(Number(arrivalProfile?.audio_preferences?.rate) || 0.96);
    setPlaybackVoiceURI(arrivalProfile?.audio_preferences?.voice_uri || "");
    setWelcomeLogged(Boolean(arrivalProfile?.welcome_played_at));
  }, [arrivalProfile]);

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    if (arrivalProfile?.visitor_id && arrivalProfile?.photo_consent && arrivalProfile?.has_photo) {
      fetchVisitorPhotoBlob(arrivalProfile.visitor_id)
        .then((blob) => {
          if (!active || typeof URL.createObjectURL !== "function") return;
          objectUrl = URL.createObjectURL(blob);
          setPhotoUrl(objectUrl);
        })
        .catch(() => {
          if (active) setPhotoUrl("");
        });
    } else {
      setPhotoUrl("");
    }
    return () => {
      active = false;
      if (objectUrl && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [arrivalProfile?.visitor_id, arrivalProfile?.photo_consent, arrivalProfile?.has_photo]);

  if (!arrivalProfile) return null;

  const hasSpeech = Boolean(
    arrivalProfile.welcome_speech_approved && arrivalProfile.welcome_speech_text?.trim()
  );
  const shouldAutoPlay = Boolean(
    hasSpeech &&
      arrivalProfile.arrival_confirmed &&
      arrivalProfile.audio_preferences?.auto_play_on_arrival !== false
  );

  const handlePlaybackStart = () => {
    if (!welcomeLogged && arrivalProfile.visit_id) {
      setWelcomeLogged(true);
      markWelcomePlayed(arrivalProfile.visit_id).catch(() => {});
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-blue-900/20 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-slate-900 p-4 text-white">
        <div className="flex items-center gap-4">
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={`${arrivalProfile.full_name} authorized reception portrait`}
              className="h-16 w-16 rounded-xl border border-white/25 object-cover"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-lg font-bold text-white">
              {(arrivalProfile.full_name || "G").slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <span className="inline-flex rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-200">
              Scheduled Guest Arrival Confirmed
            </span>
            <h4 className="mt-1 text-lg font-bold">{arrivalProfile.full_name}</h4>
            <p className="text-xs text-slate-200">
              {arrivalProfile.current_designation !== "Not Available"
                ? arrivalProfile.current_designation
                : arrivalProfile.job_role !== "Not Available"
                ? arrivalProfile.job_role
                : "Distinguished Visitor"}{" "}
              • {arrivalProfile.organization}
            </p>
          </div>
        </div>

        <div className="text-right text-xs text-slate-200">
          <p>Host: <strong className="text-white">{arrivalProfile.host_name}</strong></p>
          {arrivalProfile.scheduled_date && (
            <p>
              Appointment: {arrivalProfile.scheduled_date}
              {arrivalProfile.scheduled_time ? ` at ${arrivalProfile.scheduled_time.slice(0, 5)}` : ""}
            </p>
          )}
          {arrivalProfile.pdf_document_name && (
            <p className="text-blue-200">PDF: {arrivalProfile.pdf_document_name}</p>
          )}
        </div>
      </div>

      {hasSpeech && (
        <SynchronizedWelcomePlayer
          speechText={arrivalProfile.welcome_speech_text}
          language={playbackLanguage}
          onLanguageChange={setPlaybackLanguage}
          rate={playbackRate}
          onRateChange={setPlaybackRate}
          voiceURI={playbackVoiceURI}
          onVoiceURIChange={setPlaybackVoiceURI}
          serverAudioUrl={arrivalProfile.welcome_audio_url || ""}
          serverAudioHash={arrivalProfile.welcome_audio_hash || ""}
          serverSentenceTimings={arrivalProfile.sentence_timings || null}
          serverAudioDuration={arrivalProfile.audio_duration_seconds || 0}
          approvedByAdmin={Boolean(arrivalProfile.welcome_speech_approved)}
          autoPlay={shouldAutoPlay}
          onPlaybackStart={handlePlaybackStart}
          title="Voice Assistant — Reception Arrival"
          syncedTextTitle="Synced Speech Text"
        />
      )}

      <div className="grid gap-2.5 sm:grid-cols-2">
        {ARRIVAL_PROFILE_ITEMS.map(({ key, label }) => {
          const val = arrivalProfile[key] || "Not Available";
          const isMissing = val === "Not Available";
          return (
            <div
              key={key}
              className={`rounded-xl border p-3 text-xs ${
                isMissing
                  ? "border-slate-200 bg-slate-50 text-slate-500"
                  : "border-blue-900/15 bg-blue-50/40 text-slate-900"
              }`}
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {label}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-xs font-medium">{val}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
