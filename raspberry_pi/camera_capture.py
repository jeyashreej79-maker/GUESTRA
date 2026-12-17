"""Webcam access, in-memory consented photo capture, and optional GPIO LED signaling."""

import logging
import time
from typing import Any

try:
    import cv2
except ImportError:  # pragma: no cover
    cv2 = None

try:
    from gpiozero import LED as GPIOZeroLED
except ImportError:  # pragma: no cover
    GPIOZeroLED = None

logger = logging.getLogger("guestra.raspberry_pi.camera")


class LedStatusIndicator:
    """Optional green/red LED status indicator with automatic mock fallback."""

    def __init__(
        self,
        *,
        enabled: bool = False,
        green_pin: int = 17,
        red_pin: int = 27,
        pulse_seconds: float = 1.5,
    ):
        self.enabled = enabled and GPIOZeroLED is not None
        self.pulse_seconds = pulse_seconds
        self.last_signal: str | None = None
        self._green = GPIOZeroLED(green_pin) if self.enabled else None
        self._red = GPIOZeroLED(red_pin) if self.enabled else None

    def signal_valid(self) -> None:
        """Illuminate green LED (or record mock signal) for valid access."""
        self.last_signal = "GREEN"
        if self._red is not None:
            self._red.off()
        if self._green is not None:
            self._green.on()
            time.sleep(self.pulse_seconds)
            self._green.off()
        else:
            logger.info("LED indicator: GREEN (valid)")

    def signal_invalid(self) -> None:
        """Illuminate red LED (or record mock signal) for invalid/denied access."""
        self.last_signal = "RED"
        if self._green is not None:
            self._green.off()
        if self._red is not None:
            self._red.on()
            time.sleep(self.pulse_seconds)
            self._red.off()
        else:
            logger.info("LED indicator: RED (invalid)")

    def close(self) -> None:
        if self._green is not None:
            self._green.close()
        if self._red is not None:
            self._red.close()


class WebcamReader:
    """Thin wrapper over OpenCV VideoCapture with context-manager cleanup."""

    def __init__(self, camera_index: int = 0, mock_mode: bool = False):
        self.camera_index = camera_index
        self.mock_mode = mock_mode
        self._cap = None

    def open(self) -> None:
        if self.mock_mode:
            return
        if cv2 is None:
            raise RuntimeError(
                "OpenCV (cv2) is required when not running in mock mode. Install raspberry_pi/requirements.txt."
            )
        self._cap = cv2.VideoCapture(self.camera_index)
        if not self._cap or not self._cap.isOpened():
            raise RuntimeError(f"Unable to open webcam at camera index {self.camera_index}.")

    def read_frame(self) -> Any:
        if self.mock_mode:
            return {"mock_frame": True}
        if self._cap is None:
            self.open()
        ok, frame = self._cap.read()
        if not ok:
            return None
        return frame

    def close(self) -> None:
        if self._cap is not None:
            self._cap.release()
            self._cap = None

    def __enter__(self):
        self.open()
        return self

    def __exit__(self, exc_type, exc, tb):
        self.close()


def encode_frame_to_jpeg_bytes(frame: Any, *, mock_mode: bool = False) -> bytes:
    """Encode an OpenCV frame to in-memory JPEG bytes without writing to disk."""
    if mock_mode or isinstance(frame, dict):
        # Minimal valid JPEG-like byte payload for mock/local development.
        return b"\xff\xd8\xff\xe0MOCK_JPEG\xff\xd9"

    if cv2 is None:
        raise RuntimeError("OpenCV (cv2) is required to encode camera frames.")

    ok, encoded = cv2.imencode(".jpg", frame)
    if not ok:
        raise RuntimeError("Failed to encode camera frame to JPEG.")
    return encoded.tobytes()


def capture_consented_photo_bytes(
    *,
    photo_consent_confirmed: bool,
    frame: Any = None,
    webcam: WebcamReader | None = None,
    mock_mode: bool = False,
) -> bytes:
    """
    Capture an in-memory JPEG visitor photo ONLY when backend has confirmed photo_consent.
    Never performs face recognition and never writes photos permanently to Raspberry Pi storage.
    """
    if not photo_consent_confirmed:
        raise PermissionError(
            "Photo capture blocked: backend photo consent was not confirmed."
        )

    target_frame = frame
    if target_frame is None:
        if webcam is not None:
            target_frame = webcam.read_frame()
        elif mock_mode:
            target_frame = {"mock_frame": True}

    if target_frame is None:
        raise RuntimeError("No camera frame available for consented photo capture.")

    return encode_frame_to_jpeg_bytes(target_frame, mock_mode=mock_mode)


def detect_person_presence_in_frame(frame: Any, *, mock_mode: bool = False) -> dict[str, Any]:
    """
    Detect non-identifying person presence on an OpenCV webcam frame (or mock frame).
    Never performs facial recognition or person matching.
    """
    if mock_mode or isinstance(frame, dict):
        detected = bool(frame.get("person_present", True)) if isinstance(frame, dict) else False
        count = int(frame.get("person_count", 1 if detected else 0)) if isinstance(frame, dict) else 0
        return {
            "person_detected": detected,
            "person_count": count,
            "multiple_people": count > 1,
            "detector": "mock",
        }

    if cv2 is None:
        raise RuntimeError("OpenCV (cv2) is required for person presence detection.")

    hog = cv2.HOGDescriptor()
    hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
    rects, _weights = hog.detectMultiScale(
        frame,
        winStride=(8, 8),
        padding=(8, 8),
        scale=1.05,
    )
    count = len(rects) if rects is not None else 0
    return {
        "person_detected": count > 0,
        "person_count": int(count),
        "multiple_people": count > 1,
        "detector": "opencv_hog",
    }
