import { useCallback, useEffect, useRef, useState } from "react";
import { LANGUAGES } from "../types/voiceAssistant";

export function pickVoice(voices, language, preferredVoiceURI = "") {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  if (preferredVoiceURI) {
    const exact = voices.find((v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI);
    if (exact) return exact;
  }
  if (language === LANGUAGES.TA) {
    return (
      voices.find((v) => v.lang?.toLowerCase() === "ta-in") ||
      voices.find((v) => v.lang?.toLowerCase().startsWith("ta")) ||
      null
    );
  }
  return (
    voices.find((v) => v.lang?.toLowerCase() === "en-in") ||
    voices.find((v) => v.lang?.toLowerCase() === "en-gb") ||
    voices.find((v) => v.lang?.toLowerCase() === "en-us") ||
    voices.find((v) => v.lang?.toLowerCase().startsWith("en")) ||
    null
  );
}

function tokenizeOffsets(text) {
  const tokens = [];
  const regex = /\S+/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    tokens.push({
      word: match[0],
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return tokens;
}

/**
 * Browser Speech Synthesis hook supporting English & Tamil voices,
 * Play / Pause / Resume / Replay / Cancel, and synchronized word highlighting.
 */
export function useSpeechSynthesis({
  language = LANGUAGES.EN,
  rate = 0.96,
  voiceURI = "",
} = {}) {
  const isSupported =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance !== "undefined";

  const [voices, setVoices] = useState([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [activeWordIndex, setActiveWordIndex] = useState(-1);
  const [lastSpokenText, setLastSpokenText] = useState("");

  const fallbackTimerRef = useRef(null);
  const boundarySeenRef = useRef(false);
  const tokensRef = useRef([]);
  const isPausedRef = useRef(false);
  const isSpeakingRef = useRef(false);

  const clearFallbackTimer = useCallback(() => {
    if (fallbackTimerRef.current) {
      clearInterval(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!isSupported || !window?.speechSynthesis) return undefined;
    const syncVoices = () => {
      const list = window.speechSynthesis.getVoices?.() || [];
      setVoices(list);
    };
    syncVoices();
    if (typeof window.speechSynthesis.addEventListener === "function") {
      window.speechSynthesis.addEventListener("voiceschanged", syncVoices);
      return () => window.speechSynthesis.removeEventListener("voiceschanged", syncVoices);
    }
    return undefined;
  }, [isSupported]);

  const cancel = useCallback(() => {
    clearFallbackTimer();
    isPausedRef.current = false;
    isSpeakingRef.current = false;
    setActiveWordIndex(-1);
    if (!isSupported || !window?.speechSynthesis) {
      setIsSpeaking(false);
      setIsPaused(false);
      return;
    }
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
    setIsPaused(false);
  }, [clearFallbackTimer, isSupported]);

  const speak = useCallback(
    (text, overrideOptions = {}) => {
      const spoken = String(text || "").trim();
      if (!isSupported || !window?.speechSynthesis || !spoken) return false;

      clearFallbackTimer();
      window.speechSynthesis.cancel();

      const targetLang = overrideOptions.language || language;
      const targetRate = Number(overrideOptions.rate ?? rate) || 0.96;
      const targetVoiceURI = overrideOptions.voiceURI ?? voiceURI;

      setLastSpokenText(spoken);
      const tokens = tokenizeOffsets(spoken);
      tokensRef.current = tokens;
      boundarySeenRef.current = false;
      isPausedRef.current = false;

      const utterance = new window.SpeechSynthesisUtterance(spoken);
      utterance.lang = targetLang === LANGUAGES.TA ? "ta-IN" : "en-IN";
      utterance.rate = Math.min(1.5, Math.max(0.6, targetRate));

      const currentVoices = window.speechSynthesis.getVoices?.() || voices;
      const chosen = pickVoice(currentVoices, targetLang, targetVoiceURI);
      if (chosen) {
        utterance.voice = chosen;
      }

      utterance.onstart = () => {
        isSpeakingRef.current = true;
        setIsSpeaking(true);
        setIsPaused(false);
        setActiveWordIndex(tokens.length > 0 ? 0 : -1);

        // Smooth fallback word progression for browsers/voices that omit onboundary events
        const msPerWord = Math.max(180, Math.round(360 / utterance.rate));
        let idx = 0;
        fallbackTimerRef.current = setInterval(() => {
          if (boundarySeenRef.current || isPausedRef.current) return;
          idx = Math.min(tokens.length - 1, idx + 1);
          setActiveWordIndex(idx);
          if (idx >= tokens.length - 1) {
            clearFallbackTimer();
          }
        }, msPerWord);
      };

      utterance.onboundary = (event) => {
        if (typeof event?.charIndex !== "number") return;
        boundarySeenRef.current = true;
        const charIdx = event.charIndex;
        const foundIdx = tokens.findIndex(
          (tok) => charIdx >= tok.start && charIdx <= tok.end
        );
        if (foundIdx >= 0) {
          setActiveWordIndex(foundIdx);
        }
      };

      utterance.onend = () => {
        clearFallbackTimer();
        isPausedRef.current = false;
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        setIsPaused(false);
        setActiveWordIndex(-1);
        overrideOptions.onEnd?.();
      };

      utterance.onerror = () => {
        clearFallbackTimer();
        isPausedRef.current = false;
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        setIsPaused(false);
        setActiveWordIndex(-1);
      };

      window.speechSynthesis.speak(utterance);
      return true;
    },
    [clearFallbackTimer, isSupported, language, rate, voiceURI, voices]
  );

  const pause = useCallback(() => {
    if (!isSupported || !window?.speechSynthesis) return;
    if ((window.speechSynthesis.speaking || isSpeakingRef.current) && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
    }
    isPausedRef.current = true;
    setIsPaused(true);
  }, [isSupported]);

  const resume = useCallback(() => {
    if (!isSupported || !window?.speechSynthesis) return;
    if (window.speechSynthesis.paused || isPausedRef.current) {
      window.speechSynthesis.resume();
    }
    isPausedRef.current = false;
    setIsPaused(false);
  }, [isSupported]);

  const replay = useCallback(
    (textOverride = "", overrideOptions = {}) => {
      const target = String(textOverride || lastSpokenText || "").trim();
      if (!target) return false;
      return speak(target, overrideOptions);
    },
    [lastSpokenText, speak]
  );

  useEffect(() => {
    return () => {
      clearFallbackTimer();
      window?.speechSynthesis?.cancel();
    };
  }, [clearFallbackTimer]);

  return {
    isSupported,
    voices,
    isSpeaking,
    isPaused,
    activeWordIndex,
    speak,
    pause,
    resume,
    replay,
    cancel,
  };
}
