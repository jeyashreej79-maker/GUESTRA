import { useCallback, useEffect, useRef, useState } from "react";
import { LANGUAGES } from "../types/voiceAssistant";

function getSpeechRecognitionConstructor() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function getLocaleForLanguage(language) {
  return language === LANGUAGES.TA ? "ta-IN" : "en-IN";
}

/**
 * Browser Speech Recognition hook.
 * Processes speech ephemerally into text transcripts; never records or stores raw audio.
 */
export function useSpeechRecognition({ language = LANGUAGES.EN, onResult, onUnclear } = {}) {
  const recognitionRef = useRef(null);
  const onResultRef = useRef(onResult);
  const onUnclearRef = useRef(onUnclear);

  onResultRef.current = onResult;
  onUnclearRef.current = onUnclear;

  const isSupported = Boolean(getSpeechRecognitionConstructor());
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [errorCode, setErrorCode] = useState(null);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop calls when recognition has already ended.
      }
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(() => {
    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      setErrorCode("unsupported");
      return false;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore abort errors.
      }
    }

    const recognition = new RecognitionCtor();
    recognition.lang = getLocaleForLanguage(language);
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
      setErrorCode(null);
      setInterimTranscript("");
    };

    recognition.onresult = (event) => {
      let finalTranscript = "";
      let interim = "";
      let confidence = 1;

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || "";
        if (result.isFinal) {
          finalTranscript += transcript;
          if (typeof result[0]?.confidence === "number" && result[0].confidence > 0) {
            confidence = result[0].confidence;
          }
        } else {
          interim += transcript;
        }
      }

      setInterimTranscript(interim.trim());

      if (finalTranscript.trim()) {
        setInterimTranscript("");
        if (confidence < 0.55) {
          onUnclearRef.current?.(finalTranscript.trim());
        } else {
          onResultRef.current?.(finalTranscript.trim(), confidence);
        }
      }
    };

    recognition.onerror = (event) => {
      const code = event?.error || "unknown";
      setErrorCode(code);
      setIsListening(false);
      setInterimTranscript("");

      if (code === "not-allowed" || code === "service-not-allowed") {
        setPermissionDenied(true);
      } else if (code === "no-speech") {
        onUnclearRef.current?.("");
      }
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      return true;
    } catch {
      setIsListening(false);
      setErrorCode("start-failed");
      return false;
    }
  }, [language]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore cleanup errors.
        }
      }
    };
  }, []);

  return {
    isSupported,
    isListening,
    interimTranscript,
    permissionDenied,
    errorCode,
    startListening,
    stopListening,
    clearError: () => setErrorCode(null),
  };
}
