"""Non-identifying person-presence detection using OpenCV (HOG + UpperBody + FrontalFace presence count)."""

from io import BytesIO
from typing import Any

from PIL import Image, ImageStat

try:
    import cv2
    import numpy as np
except ImportError:  # pragma: no cover
    cv2 = None
    np = None

_HOG_DETECTOR = None
_UPPERBODY_CASCADE = None
_FACE_CASCADE = None
_MODELS_INITIALIZED = False


def _ensure_opencv_models() -> dict[str, bool]:
    """Load OpenCV person-presence detectors once at startup (presence only, never recognition)."""
    global _HOG_DETECTOR, _UPPERBODY_CASCADE, _FACE_CASCADE, _MODELS_INITIALIZED

    if cv2 is None or np is None:  # pragma: no cover
        return {"hog": False, "upperbody": False, "frontal_face_presence": False}

    if not _MODELS_INITIALIZED:
        hog = cv2.HOGDescriptor()
        hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
        _HOG_DETECTOR = hog

        upper_path = cv2.data.haarcascades + "haarcascade_upperbody.xml"
        uc = cv2.CascadeClassifier(upper_path)
        _UPPERBODY_CASCADE = uc if not uc.empty() else None

        face_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        fc = cv2.CascadeClassifier(face_path)
        _FACE_CASCADE = fc if not fc.empty() else None

        _MODELS_INITIALIZED = True

    return {
        "hog": _HOG_DETECTOR is not None,
        "upperbody": _UPPERBODY_CASCADE is not None,
        "frontal_face_presence": _FACE_CASCADE is not None,
    }


def get_detector_status() -> dict[str, Any]:
    """Return whether OpenCV person-detection models are loaded and ready."""
    models = _ensure_opencv_models()
    cv2_ready = cv2 is not None and any(models.values())
    return {
        "ready": True,
        "cv2_available": cv2 is not None,
        "cv2_version": getattr(cv2, "__version__", None),
        "detector": "opencv_person_presence" if cv2_ready else "pillow_presence",
        "models_loaded": models,
    }


def detect_person_presence_from_bytes(image_bytes: bytes) -> dict[str, Any]:
    """
    Detect person presence ONLY (never facial recognition, matching, or identity inference).
    Combines OpenCV frontal-face presence, upper-body cascade, and HOG people detector
    so both full-body and webcam desk visitors are reliably detected while empty frames return False.
    """
    models = _ensure_opencv_models()
    if cv2 is not None and np is not None and any(models.values()):
        arr = np.frombuffer(image_bytes, dtype=np.uint8)
        frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if frame is not None and frame.size > 0:
            height, width = frame.shape[:2]
            if width > 480:
                scale = 480.0 / float(width)
                frame = cv2.resize(frame, (480, max(1, int(height * scale))))

            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            # Empty/blank solid frame check (zero structural variance cannot contain a person).
            if float(np.std(gray)) < 5.0:
                return {
                    "person_detected": False,
                    "person_count": 0,
                    "multiple_people": False,
                    "confidence": 0.0,
                    "detector": "opencv_person_presence",
                }

            gray_eq = cv2.equalizeHist(gray)

            face_count = 0
            if _FACE_CASCADE is not None:
                faces = _FACE_CASCADE.detectMultiScale(
                    gray_eq,
                    scaleFactor=1.15,
                    minNeighbors=5,
                    minSize=(28, 28),
                )
                face_count = len(faces) if faces is not None else 0

            upper_count = 0
            if _UPPERBODY_CASCADE is not None:
                uppers = _UPPERBODY_CASCADE.detectMultiScale(
                    gray_eq,
                    scaleFactor=1.15,
                    minNeighbors=4,
                    minSize=(48, 48),
                )
                upper_count = len(uppers) if uppers is not None else 0

            hog_count = 0
            hog_conf = 0.0
            if _HOG_DETECTOR is not None and frame.shape[0] >= 128 and frame.shape[1] >= 64:
                rects, weights = _HOG_DETECTOR.detectMultiScale(
                    frame,
                    winStride=(8, 8),
                    padding=(8, 8),
                    scale=1.05,
                )
                hog_count = len(rects) if rects is not None else 0
                if weights is not None and len(weights) > 0:
                    hog_conf = float(max(weights))

            person_count = max(face_count, upper_count, hog_count)
            detected = person_count > 0
            confidence = hog_conf if hog_count > 0 else (0.9 if face_count > 0 else (0.75 if upper_count > 0 else 0.0))
            return {
                "person_detected": bool(detected),
                "person_count": int(person_count),
                "multiple_people": person_count > 1,
                "confidence": round(min(1.0, max(0.0, confidence)), 3),
                "detector": "opencv_person_presence",
            }

    # Lightweight Pillow fallback if OpenCV binary is absent.
    with Image.open(BytesIO(image_bytes)) as img:
        gray_img = img.convert("L").resize((64, 48))
        w, h = gray_img.size
        center = gray_img.crop((w // 4, h // 6, (3 * w) // 4, (5 * h) // 6))
        stat_full = ImageStat.Stat(gray_img)
        stat_center = ImageStat.Stat(center)
        stddev_center = float(stat_center.stddev[0]) if stat_center.stddev else 0.0
        mean_diff = abs(float(stat_center.mean[0]) - float(stat_full.mean[0]))
        score = min(1.0, (stddev_center / 35.0) * 0.7 + (mean_diff / 30.0) * 0.3)
        detected = stddev_center >= 12.0 or mean_diff >= 10.0

    return {
        "person_detected": bool(detected),
        "person_count": 1 if detected else 0,
        "multiple_people": False,
        "confidence": round(score, 3),
        "detector": "pillow_presence",
    }
