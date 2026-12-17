"""Server-side welcome speech TTS generation, sentence-timing alignment, and hash caching."""

import asyncio
from io import BytesIO
import hashlib
import logging
from pathlib import Path
import re
import uuid
import wave

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import FileSystemStorage

from apps.ai_services.models import WelcomeAudioCache

logger = logging.getLogger(__name__)

AVAILABLE_VOICES = {
    "en": [
        {"id": "en-IN-NeerjaNeural", "label": "Neerja (English - India, Warm)", "engine": "edge_tts"},
        {"id": "en-IN-PrabhatNeural", "label": "Prabhat (English - India, Formal)", "engine": "edge_tts"},
        {"id": "en-US-AriaNeural", "label": "Aria (English - US, Reception)", "engine": "edge_tts"},
        {"id": "gemini:Kore", "label": "Gemini Kore (AI Studio Voice)", "engine": "gemini_tts"},
    ],
    "ta": [
        {"id": "ta-IN-PallaviNeural", "label": "Pallavi (தமிழ் - India, Natural)", "engine": "edge_tts"},
        {"id": "ta-IN-ValluvarNeural", "label": "Valluvar (தமிழ் - India, Formal)", "engine": "edge_tts"},
        {"id": "gemini:Kore", "label": "Gemini Kore (Multilingual Tamil)", "engine": "gemini_tts"},
    ],
}

DEFAULT_VOICE_BY_LANG = {
    "en": "en-IN-NeerjaNeural",
    "ta": "ta-IN-PallaviNeural",
}


class TTSUnavailableError(Exception):
    """Raised when no server-side TTS provider could synthesize audio."""


def normalize_language(language: str) -> str:
    return "ta" if str(language or "").lower().startswith("ta") else "en"


def resolve_voice(language: str, voice: str = "") -> str:
    lang = normalize_language(language)
    cleaned = (voice or "").strip()
    allowed = {v["id"] for v in AVAILABLE_VOICES[lang]}
    if cleaned in allowed:
        return cleaned
    return DEFAULT_VOICE_BY_LANG[lang]


def compute_audio_cache_hash(*, text: str, voice: str, language: str) -> str:
    normalized = f"{text.strip()}|{voice.strip()}|{normalize_language(language)}"
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def split_sentences(text: str) -> list[str]:
    """Split speech script into clean sentences/paragraphs for synchronized display."""
    cleaned = (text or "").strip()
    if not cleaned:
        return []
    blocks = [b.strip() for b in re.split(r"\n+", cleaned) if b.strip()]
    sentences: list[str] = []
    for block in blocks:
        parts = re.split(r"(?<=[.!?।])\s+", block)
        for p in parts:
            s = p.strip()
            if s:
                sentences.append(s)
    return sentences or [cleaned]


def estimate_sentence_timings(sentences: list[str], total_duration: float) -> list[dict]:
    if not sentences:
        return []
    duration = max(float(total_duration or 0.0), max(1.5, len(sentences) * 2.2))
    weights = [max(len(s), 8) for s in sentences]
    total_weight = sum(weights) or 1
    timings: list[dict] = []
    cursor = 0.0
    for idx, (sentence, weight) in enumerate(zip(sentences, weights)):
        slice_dur = duration * (weight / total_weight)
        end = duration if idx == len(sentences) - 1 else round(cursor + slice_dur, 3)
        timings.append(
            {
                "index": idx,
                "text": sentence,
                "start": round(cursor, 3),
                "end": end,
            }
        )
        cursor = end
    return timings


def _resolve_audio_file_path(relative_path: str) -> Path | None:
    cleaned = (relative_path or "").strip()
    if not cleaned:
        return None
    media_root = Path(settings.MEDIA_ROOT).resolve()
    candidate = (media_root / cleaned).resolve()
    if media_root not in candidate.parents:
        return None
    return candidate


def _synthesize_with_edge_tts(text: str, voice: str) -> tuple[bytes, float, list[dict]]:
    import edge_tts

    async def _run():
        communicate = edge_tts.Communicate(
            text,
            voice,
            rate="-4%",
            boundary="SentenceBoundary",
        )
        audio_chunks: list[bytes] = []
        boundaries: list[dict] = []
        async for msg in communicate.stream():
            if msg["type"] == "audio":
                audio_chunks.append(msg["data"])
            elif msg["type"] == "SentenceBoundary":
                start_sec = float(msg.get("offset", 0)) / 10_000_000.0
                dur_sec = float(msg.get("duration", 0)) / 10_000_000.0
                b_text = (msg.get("text") or "").strip()
                if b_text:
                    boundaries.append(
                        {
                            "index": len(boundaries),
                            "text": b_text,
                            "start": round(start_sec, 3),
                            "end": round(start_sec + max(dur_sec, 0.4), 3),
                        }
                    )
        return b"".join(audio_chunks), boundaries

    try:
        loop = asyncio.new_event_loop()
        try:
            audio_bytes, boundaries = loop.run_until_complete(_run())
        finally:
            loop.close()
    except Exception as exc:
        raise TTSUnavailableError(f"Edge TTS failed: {type(exc).__name__}") from exc

    if not audio_bytes:
        raise TTSUnavailableError("Edge TTS returned empty audio.")

    # Align boundary sentences to exact displayed sentences cleanly
    sentences = split_sentences(text)
    if boundaries:
        total_duration = max(b["end"] for b in boundaries)
        if len(boundaries) == len(sentences):
            aligned = [
                {
                    "index": idx,
                    "text": sentences[idx],
                    "start": boundaries[idx]["start"],
                    "end": boundaries[idx]["end"],
                }
                for idx in range(len(sentences))
            ]
        else:
            aligned = estimate_sentence_timings(sentences, total_duration)
    else:
        word_count = max(len(text.split()), 1)
        total_duration = round(word_count / 2.2, 2)
        aligned = estimate_sentence_timings(sentences, total_duration)

    return audio_bytes, round(total_duration, 3), aligned


def _synthesize_with_gtts(text: str, language: str) -> tuple[bytes, float, list[dict]]:
    from gtts import gTTS

    buf = BytesIO()
    tts = gTTS(text=text, lang=normalize_language(language), slow=False)
    tts.write_to_fp(buf)
    audio_bytes = buf.getvalue()
    if not audio_bytes:
        raise TTSUnavailableError("gTTS returned empty audio.")
    sentences = split_sentences(text)
    word_count = max(len(text.split()), 1)
    est_duration = round(max(2.0, word_count / 2.2), 3)
    return audio_bytes, est_duration, estimate_sentence_timings(sentences, est_duration)


def _synthesize_with_gemini_tts(text: str, voice_id: str) -> tuple[bytes, float, list[dict]]:
    api_key = getattr(settings, "GEMINI_API_KEY", "").strip()
    if not api_key:
        raise TTSUnavailableError("GEMINI_API_KEY not configured for Gemini TTS.")
    from google import genai
    from google.genai import types

    voice_name = voice_id.split(":", 1)[1] if ":" in voice_id else "Kore"
    client = genai.Client(api_key=api_key)
    response = client.models.generate_content(
        model="gemini-2.5-flash-preview-tts",
        contents=text,
        config=types.GenerateContentConfig(
            response_modalities=["AUDIO"],
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice_name)
                )
            ),
        ),
    )
    pcm_data = b""
    for candidate in getattr(response, "candidates", []) or []:
        for part in getattr(candidate.content, "parts", []) or []:
            inline = getattr(part, "inline_data", None)
            if inline and getattr(inline, "data", None):
                pcm_data = inline.data
                break
        if pcm_data:
            break

    if not pcm_data:
        raise TTSUnavailableError("Gemini TTS returned no audio payload.")

    # Wrap 24kHz 16-bit mono PCM in standard WAV container
    wav_buf = BytesIO()
    with wave.open(wav_buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(24000)
        wf.writeframes(pcm_data)
    wav_bytes = wav_buf.getvalue()
    duration = round(len(pcm_data) / (24000 * 2), 3)
    timings = estimate_sentence_timings(split_sentences(text), duration)
    return wav_bytes, duration, timings


def get_or_create_welcome_audio(
    *,
    text: str,
    language: str = "en",
    voice: str = "",
) -> dict:
    """
    Generate or retrieve cached server-side TTS welcome audio keyed by sha256(text|voice|lang).
    Never regenerates an already cached clip.
    """
    cleaned_text = (text or "").strip()
    if not cleaned_text:
        raise ValueError("Welcome speech text cannot be empty.")

    target_lang = normalize_language(language)
    selected_voice = resolve_voice(target_lang, voice)
    cache_hash = compute_audio_cache_hash(
        text=cleaned_text,
        voice=selected_voice,
        language=target_lang,
    )

    existing = WelcomeAudioCache.objects.filter(cache_hash=cache_hash).first()
    if existing:
        resolved = _resolve_audio_file_path(existing.audio_path)
        if resolved and resolved.is_file():
            return {
                "audio_hash": existing.cache_hash,
                "audio_url": f"/api/ai/welcome-audio/{existing.cache_hash}/",
                "cached": True,
                "engine": existing.engine,
                "voice": existing.voice_name,
                "language": existing.language,
                "content_type": existing.content_type,
                "duration_seconds": existing.duration_seconds,
                "sentence_timings": existing.sentence_timings or [],
            }
        existing.delete()

    audio_bytes = b""
    duration_seconds = 0.0
    sentence_timings: list[dict] = []
    engine_used = "edge_tts"
    ext = "mp3"
    content_type = "audio/mpeg"

    if selected_voice.startswith("gemini:"):
        try:
            audio_bytes, duration_seconds, sentence_timings = _synthesize_with_gemini_tts(
                cleaned_text, selected_voice
            )
            engine_used = "gemini_tts"
            ext = "wav"
            content_type = "audio/wav"
        except Exception as exc:
            logger.warning("Gemini TTS failed (%s); falling back to edge_tts.", type(exc).__name__)
            selected_voice = DEFAULT_VOICE_BY_LANG[target_lang]

    if not audio_bytes:
        try:
            audio_bytes, duration_seconds, sentence_timings = _synthesize_with_edge_tts(
                cleaned_text, selected_voice
            )
            engine_used = "edge_tts"
        except Exception as exc:
            logger.warning("Edge TTS failed (%s); trying gTTS fallback.", type(exc).__name__)
            try:
                audio_bytes, duration_seconds, sentence_timings = _synthesize_with_gtts(
                    cleaned_text, target_lang
                )
                engine_used = "gtts"
            except Exception as gtts_exc:
                raise TTSUnavailableError(
                    "All server-side TTS providers failed; use browser speech synthesis fallback."
                ) from gtts_exc

    rel_path = f"welcome_audio/{cache_hash}.{ext}"
    storage = FileSystemStorage(location=settings.MEDIA_ROOT)
    saved_rel = storage.save(rel_path, ContentFile(audio_bytes))

    record, _ = WelcomeAudioCache.objects.update_or_create(
        cache_hash=cache_hash,
        defaults={
            "language": target_lang,
            "voice_name": selected_voice,
            "engine": engine_used,
            "audio_path": saved_rel,
            "content_type": content_type,
            "duration_seconds": duration_seconds,
            "sentence_timings": sentence_timings,
        },
    )

    return {
        "audio_hash": record.cache_hash,
        "audio_url": f"/api/ai/welcome-audio/{record.cache_hash}/",
        "cached": False,
        "engine": record.engine,
        "voice": record.voice_name,
        "language": record.language,
        "content_type": record.content_type,
        "duration_seconds": record.duration_seconds,
        "sentence_timings": record.sentence_timings,
    }


def lookup_cached_welcome_audio(*, text: str, language: str = "en", voice: str = "") -> dict | None:
    cleaned = (text or "").strip()
    if not cleaned:
        return None
    target_lang = normalize_language(language)
    selected_voice = resolve_voice(target_lang, voice)
    cache_hash = compute_audio_cache_hash(
        text=cleaned,
        voice=selected_voice,
        language=target_lang,
    )
    existing = WelcomeAudioCache.objects.filter(cache_hash=cache_hash).first()
    if not existing:
        return None
    resolved = _resolve_audio_file_path(existing.audio_path)
    if not resolved or not resolved.is_file():
        return None
    return {
        "audio_hash": existing.cache_hash,
        "audio_url": f"/api/ai/welcome-audio/{existing.cache_hash}/",
        "cached": True,
        "engine": existing.engine,
        "voice": existing.voice_name,
        "language": existing.language,
        "content_type": existing.content_type,
        "duration_seconds": existing.duration_seconds,
        "sentence_timings": existing.sentence_timings or [],
    }


def open_cached_welcome_audio(audio_hash: str) -> tuple[Path, str]:
    record = WelcomeAudioCache.objects.filter(cache_hash=audio_hash).first()
    if not record:
        raise FileNotFoundError("Welcome audio clip not found.")
    resolved = _resolve_audio_file_path(record.audio_path)
    if not resolved or not resolved.is_file():
        raise FileNotFoundError("Welcome audio file missing from storage.")
    return resolved, record.content_type
