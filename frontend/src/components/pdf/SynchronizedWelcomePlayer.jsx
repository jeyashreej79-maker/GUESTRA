import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSpeechSynthesis } from "../../hooks/useSpeechSynthesis";
import { generateWelcomeAudio, getWelcomeVoices } from "../../services/visitorService";
import { LANGUAGES } from "../../types/voiceAssistant";
import { Button } from "../common";

const DEFAULT_SERVER_VOICES = {
  en: [
    { id: "en-IN-NeerjaNeural", label: "Neerja (English - India, Warm)", engine: "edge_tts" },
    { id: "en-IN-PrabhatNeural", label: "Prabhat (English - India, Formal)", engine: "edge_tts" },
    { id: "en-US-AriaNeural", label: "Aria (English - US, Reception)", engine: "edge_tts" },
    { id: "gemini:Kore", label: "Gemini Kore (AI Studio Voice)", engine: "gemini_tts" },
  ],
  ta: [
    { id: "ta-IN-PallaviNeural", label: "Pallavi (தமிழ் - India, Natural)", engine: "edge_tts" },
    { id: "ta-IN-ValluvarNeural", label: "Valluvar (தமிழ் - India, Formal)", engine: "edge_tts" },
    { id: "gemini:Kore", label: "Gemini Kore (Multilingual Tamil)", engine: "gemini_tts" },
  ],
};

function splitSentencesLocal(text) {
  const cleaned = String(text || "").trim();
  if (!cleaned) return [];
  const blocks = cleaned
    .split(/\n+/)
    .map((b) => b.trim())
    .filter(Boolean);
  const out = [];
  for (const block of blocks) {
    const parts = block.split(/(?<=[.!?।])\s+/);
    for (const p of parts) {
      const s = p.trim();
      if (s) out.push(s);
    }
  }
  return out.length > 0 ? out : [cleaned];
}

/**
 * Voice Assistant & Sentence-Synchronized Speech Text Player.
 * Prefers cached server-side TTS audio (<audio> + exact sentence timings)
 * and falls back cleanly to browser Web Speech API if server audio is unavailable.
 */
export function SynchronizedWelcomePlayer({
  speechText = "",
  language = LANGUAGES.EN,
  onLanguageChange,
  rate = 0.96,
  onRateChange,
  voiceURI = "",
  onVoiceURIChange,
  serverAudioUrl = "",
  serverAudioHash = "",
  serverSentenceTimings = null,
  serverAudioDuration = 0,
  onServerAudioGenerated,
  enabled = true,
  onEnabledChange,
  approvedByAdmin = true,
  autoPlay = false,
  onPlaybackStart,
  onPlaybackComplete,
  showVoiceSettings = true,
  title = "Voice Assistant",
  syncedTextTitle = "Synced Speech Text",
}) {
  const audioRef = useRef(null);
  const autoPlayedKeyRef = useRef("");

  const [voiceCatalog, setVoiceCatalog] = useState(DEFAULT_SERVER_VOICES);
  const [audioUrl, setAudioUrl] = useState(serverAudioUrl || "");
  const [audioHash, setAudioHash] = useState(serverAudioHash || "");
  const [sentenceTimings, setSentenceTimings] = useState(serverSentenceTimings || []);
  const [durationSec, setDurationSec] = useState(Number(serverAudioDuration) || 0);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isAudioPaused, setIsAudioPaused] = useState(false);
  const [isCached, setIsCached] = useState(Boolean(serverAudioUrl));
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [audioError, setAudioError] = useState("");
  const [fallbackSentenceIdx, setFallbackSentenceIdx] = useState(-1);
  const fallbackSentenceTimerRef = useRef(null);

  const {
    isSupported: isWebSpeechSupported,
    isSpeaking: isWebSpeaking,
    isPaused: isWebPaused,
    speak: webSpeak,
    pause: webPause,
    resume: webResume,
    cancel: webCancel,
  } = useSpeechSynthesis({ language, rate });

  useEffect(() => {
    setAudioUrl(serverAudioUrl || "");
    setAudioHash(serverAudioHash || "");
    setSentenceTimings(Array.isArray(serverSentenceTimings) ? serverSentenceTimings : []);
    setDurationSec(Number(serverAudioDuration) || 0);
    setIsCached(Boolean(serverAudioUrl));
  }, [serverAudioUrl, serverAudioHash, serverSentenceTimings, serverAudioDuration]);

  useEffect(() => {
    let active = true;
    getWelcomeVoices()
      .then((data) => {
        if (active && data && (data.en || data.ta)) {
          setVoiceCatalog(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const clearFallbackTimer = useCallback(() => {
    if (fallbackSentenceTimerRef.current) {
      clearInterval(fallbackSentenceTimerRef.current);
      fallbackSentenceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearFallbackTimer();
    };
  }, [clearFallbackTimer]);

  const langKey = language === LANGUAGES.TA ? "ta" : "en";
  const availableVoices = voiceCatalog[langKey] || DEFAULT_SERVER_VOICES[langKey];
  const selectedVoiceId = voiceURI || availableVoices[0]?.id || "";

  const sentences = useMemo(() => {
    if (Array.isArray(sentenceTimings) && sentenceTimings.length > 0) {
      return sentenceTimings;
    }
    const list = splitSentencesLocal(speechText);
    const estTotal = Math.max(2, list.length * 2.5);
    let cursor = 0;
    return list.map((text, index) => {
      const slice = estTotal / list.length;
      const item = { index, text, start: cursor, end: cursor + slice };
      cursor += slice;
      return item;
    });
  }, [sentenceTimings, speechText]);

  const activeSentenceIndex = useMemo(() => {
    if (isWebSpeaking && fallbackSentenceIdx >= 0) {
      return fallbackSentenceIdx;
    }
    if (!isAudioPlaying && !isAudioPaused) return -1;
    const found = sentences.findIndex(
      (s) => currentTimeSec >= s.start && currentTimeSec <= s.end + 0.08
    );
    if (found >= 0) return found;
    if (currentTimeSec > 0 && sentences.length > 0) {
      return sentences.length - 1;
    }
    return 0;
  }, [isWebSpeaking, fallbackSentenceIdx, isAudioPlaying, isAudioPaused, sentences, currentTimeSec]);

  const stopAllPlayback = useCallback(() => {
    clearFallbackTimer();
    setFallbackSentenceIdx(-1);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsAudioPlaying(false);
    setIsAudioPaused(false);
    setCurrentTimeSec(0);
    webCancel();
  }, [clearFallbackTimer, webCancel]);

  const playWithWebSpeechFallback = useCallback(
    (textToSpeak) => {
      if (!textToSpeak || !isWebSpeechSupported) return false;
      clearFallbackTimer();
      const list = splitSentencesLocal(textToSpeak);
      let idx = 0;
      setFallbackSentenceIdx(0);
      const started = webSpeak(textToSpeak, {
        language,
        rate,
        onEnd: () => {
          clearFallbackTimer();
          setFallbackSentenceIdx(-1);
          onPlaybackComplete?.();
        },
      });
      if (started && list.length > 1) {
        const msPerSentence = Math.max(1600, Math.round(2800 / (rate || 1)));
        fallbackSentenceTimerRef.current = setInterval(() => {
          idx += 1;
          if (idx >= list.length) {
            clearFallbackTimer();
          } else {
            setFallbackSentenceIdx(idx);
          }
        }, msPerSentence);
      }
      return started;
    },
    [clearFallbackTimer, isWebSpeechSupported, language, onPlaybackComplete, rate, webSpeak]
  );

  const ensureAndPlayAudio = useCallback(
    async ({ forceUrl = "" } = {}) => {
      if (!enabled || !speechText?.trim()) return;
      setAudioError("");
      stopAllPlayback();
      onPlaybackStart?.();

      let targetUrl = forceUrl || audioUrl;
      let targetTimings = sentenceTimings;
      let fallbackNeeded = false;

      if (!targetUrl && approvedByAdmin) {
        setIsGeneratingAudio(true);
        try {
          const res = await generateWelcomeAudio({
            text: speechText,
            language: langKey,
            voice: selectedVoiceId,
            approvedByAdmin,
          });
          if (res?.fallback_to_browser_tts || !res?.audio_url) {
            fallbackNeeded = true;
            if (Array.isArray(res?.sentence_timings)) {
              setSentenceTimings(res.sentence_timings);
            }
          } else {
            targetUrl = res.audio_url;
            targetTimings = res.sentence_timings || [];
            setAudioUrl(res.audio_url);
            setAudioHash(res.audio_hash || "");
            setSentenceTimings(targetTimings);
            setDurationSec(Number(res.duration_seconds) || 0);
            setIsCached(Boolean(res.cached));
            onServerAudioGenerated?.(res);
          }
        } catch {
          fallbackNeeded = true;
        } finally {
          setIsGeneratingAudio(false);
        }
      }

      if (targetUrl && !fallbackNeeded && audioRef.current) {
        try {
          audioRef.current.src = targetUrl;
          audioRef.current.playbackRate = Math.min(1.5, Math.max(0.7, Number(rate) || 0.96));
          const playPromise = audioRef.current.play();
          if (playPromise && typeof playPromise.then === "function") {
            await playPromise;
          }
          setIsAudioPlaying(true);
          setIsAudioPaused(false);
          return;
        } catch {
          // Browser blocked autoplay or audio failed -> fall back gracefully
          setAudioError("Browser blocked autoplay or audio playback failed; using fallback/manual controls.");
        }
      }

      playWithWebSpeechFallback(speechText);
    },
    [
      approvedByAdmin,
      audioUrl,
      enabled,
      langKey,
      onPlaybackStart,
      onServerAudioGenerated,
      playWithWebSpeechFallback,
      rate,
      selectedVoiceId,
      sentenceTimings,
      speechText,
      stopAllPlayback,
    ]
  );

  const handleGenerateServerAudio = async () => {
    if (!speechText?.trim() || !approvedByAdmin) return;
    setAudioError("");
    setIsGeneratingAudio(true);
    try {
      const res = await generateWelcomeAudio({
        text: speechText,
        language: langKey,
        voice: selectedVoiceId,
        approvedByAdmin,
      });
      if (res?.fallback_to_browser_tts || !res?.audio_url) {
        setAudioError(res?.detail || "Server TTS unavailable; Web Speech fallback ready.");
        if (Array.isArray(res?.sentence_timings)) {
          setSentenceTimings(res.sentence_timings);
        }
      } else {
        setAudioUrl(res.audio_url);
        setAudioHash(res.audio_hash || "");
        setSentenceTimings(res.sentence_timings || []);
        setDurationSec(Number(res.duration_seconds) || 0);
        setIsCached(Boolean(res.cached));
        onServerAudioGenerated?.(res);
      }
    } catch (err) {
      setAudioError(err?.response?.data?.detail || "Could not generate server TTS audio.");
    } finally {
      setIsGeneratingAudio(false);
    }
  };

  const handlePause = () => {
    if (isAudioPlaying && audioRef.current) {
      audioRef.current.pause();
      setIsAudioPlaying(false);
      setIsAudioPaused(true);
    } else if (isWebSpeaking) {
      webPause();
    }
  };

  const handleResume = async () => {
    if (isAudioPaused && audioRef.current) {
      try {
        await audioRef.current.play();
        setIsAudioPlaying(true);
        setIsAudioPaused(false);
      } catch {
        setAudioError("Could not resume audio playback.");
      }
    } else if (isWebPaused) {
      webResume();
    }
  };

  useEffect(() => {
    const key = `${speechText?.trim()}|${audioUrl}`;
    if (
      autoPlay &&
      enabled &&
      speechText?.trim() &&
      autoPlayedKeyRef.current !== key
    ) {
      autoPlayedKeyRef.current = key;
      ensureAndPlayAudio({ forceUrl: audioUrl });
    }
  }, [autoPlay, enabled, speechText, audioUrl, ensureAndPlayAudio]);

  const isPlaying = isAudioPlaying || (isWebSpeaking && !isWebPaused);
  const isPaused = isAudioPaused || isWebPaused;
  const effectiveDuration = Math.max(durationSec, audioRef.current?.duration || 0, 1);
  const progressPct = isPlaying || isPaused
    ? Math.min(100, Math.round((currentTimeSec / effectiveDuration) * 100))
    : 0;

  const statusText = !enabled
    ? "Voice Assistant Disabled"
    : isGeneratingAudio
    ? "Generating Audio..."
    : isPlaying
    ? isAudioPlaying
      ? "Playing Cached Server Audio"
      : "Playing (Web Speech Fallback)"
    : isPaused
    ? "Paused"
    : audioUrl
    ? isCached
      ? "Cached Audio Ready"
      : "Server Audio Generated"
    : speechText?.trim()
    ? "Speech Text Ready"
    : "Waiting for Approved Speech";

  return (
    <div className="space-y-4">
      {/* Hidden real HTMLAudioElement for server-side MP3/WAV playback & timeupdate sync */}
      <audio
        ref={audioRef}
        preload="auto"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDurationSec(d);
        }}
        onTimeUpdate={(e) => {
          setCurrentTimeSec(e.currentTarget.currentTime || 0);
        }}
        onEnded={() => {
          setIsAudioPlaying(false);
          setIsAudioPaused(false);
          setCurrentTimeSec(effectiveDuration);
          onPlaybackComplete?.();
        }}
        onError={() => {
          if (isAudioPlaying) {
            setIsAudioPlaying(false);
            setIsAudioPaused(false);
            playWithWebSpeechFallback(speechText);
          }
        }}
      />

      {/* Voice Assistant Card */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">{title}</h4>
              <p className="text-xs text-slate-500">
                Status: <strong className="text-blue-950">{statusText}</strong>
                {audioHash ? ` • Cache: ${audioHash.slice(0, 8)}` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onEnabledChange && (
              <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => {
                    const next = e.target.checked;
                    if (!next) stopAllPlayback();
                    onEnabledChange(next);
                  }}
                  className="h-3.5 w-3.5 rounded border-slate-300"
                />
                <span>{enabled ? "Voice Enabled" : "Voice Disabled"}</span>
              </label>
            )}

            {approvedByAdmin && speechText?.trim() && (
              <Button
                type="button"
                variant="secondary"
                disabled={!enabled || isGeneratingAudio}
                onClick={handleGenerateServerAudio}
                className="px-3 py-1.5 text-xs"
              >
                {isGeneratingAudio ? "Generating..." : audioUrl ? "Refresh Audio" : "Generate Audio"}
              </Button>
            )}

            {!isPlaying && !isPaused && (
              <Button
                type="button"
                onClick={() => ensureAndPlayAudio()}
                disabled={!enabled || !speechText?.trim() || isGeneratingAudio}
                className="px-3.5 py-1.5 text-xs"
              >
                Play Welcome
              </Button>
            )}
            {isPlaying && (
              <Button
                type="button"
                variant="secondary"
                onClick={handlePause}
                className="px-3.5 py-1.5 text-xs"
              >
                Pause
              </Button>
            )}
            {isPaused && (
              <Button
                type="button"
                onClick={handleResume}
                className="px-3.5 py-1.5 text-xs"
              >
                Resume
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              onClick={() => ensureAndPlayAudio()}
              disabled={!enabled || !speechText?.trim() || isGeneratingAudio}
              className="px-3.5 py-1.5 text-xs"
            >
              Replay
            </Button>
            {(isPlaying || isPaused) && (
              <Button
                type="button"
                variant="secondary"
                onClick={stopAllPlayback}
                className="px-3 py-1.5 text-xs"
              >
                Stop
              </Button>
            )}
          </div>
        </div>

        {showVoiceSettings && (
          <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Voice Language
              </label>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAudioUrl("");
                    onLanguageChange?.(LANGUAGES.EN);
                  }}
                  className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    language === LANGUAGES.EN
                      ? "bg-slate-900 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAudioUrl("");
                    onLanguageChange?.(LANGUAGES.TA);
                  }}
                  className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    language === LANGUAGES.TA
                      ? "bg-slate-900 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  தமிழ் (Tamil)
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="tts-voice-select"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-600"
              >
                Neural Voice
              </label>
              <select
                id="tts-voice-select"
                value={selectedVoiceId}
                onChange={(e) => {
                  setAudioUrl("");
                  onVoiceURIChange?.(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                {availableVoices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="tts-rate-range"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-600"
              >
                Speaking Pace ({Number(rate).toFixed(2)}x)
              </label>
              <input
                id="tts-rate-range"
                type="range"
                min="0.75"
                max="1.25"
                step="0.05"
                value={rate}
                onChange={(e) => onRateChange?.(Number(e.target.value))}
                className="mt-1.5 w-full accent-slate-900"
              />
            </div>
          </div>
        )}

        {/* Audio Progress Bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] font-medium text-slate-500">
            <span>Audio Progress</span>
            <span>
              {currentTimeSec.toFixed(1)}s / {effectiveDuration.toFixed(1)}s
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-2 rounded-full bg-slate-900 transition-all duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {audioError && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {audioError}
          </p>
        )}
      </div>

      {/* Synced Speech Text Card (Directly Below Voice Assistant) */}
      {speechText?.trim() ? (
        <div className="space-y-2 rounded-2xl border border-blue-900/15 bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-900">{syncedTextTitle}</h4>
            <span className="text-[11px] font-semibold text-blue-900">
              {activeSentenceIndex >= 0
                ? `Sentence ${activeSentenceIndex + 1} of ${sentences.length}`
                : `${sentences.length} sentence(s)`}
            </span>
          </div>
          <div
            aria-live="polite"
            className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-900"
          >
            {sentences.map((s) => {
              const isActive = s.index === activeSentenceIndex;
              const isDone = activeSentenceIndex >= 0 && s.index < activeSentenceIndex;
              return (
                <p
                  key={s.index}
                  data-testid={`synced-sentence-${s.index}`}
                  data-active={isActive ? "true" : "false"}
                  className={`rounded-lg px-2.5 py-1.5 transition ${
                    isActive
                      ? "bg-slate-900 font-semibold text-white shadow-sm"
                      : isDone
                      ? "text-blue-900 opacity-85"
                      : "text-slate-800"
                  }`}
                >
                  {s.text}
                </p>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
