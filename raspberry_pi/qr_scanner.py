"""Raspberry Pi entrance QR scanner supporting check-in, check-out, consented photo capture, and mock mode."""

import argparse
from dataclasses import dataclass
import logging
import sys
import time
from typing import Any

try:
    from pyzbar import pyzbar
except ImportError:  # pragma: no cover
    pyzbar = None

try:
    import cv2
except ImportError:  # pragma: no cover
    cv2 = None

try:
    from .api_client import ApiClientError, GuestraPiApiClient
    from .camera_capture import (
        LedStatusIndicator,
        WebcamReader,
        capture_consented_photo_bytes,
    )
    from .config import PiClientConfig, load_config
except ImportError:  # pragma: no cover
    from api_client import ApiClientError, GuestraPiApiClient
    from camera_capture import (
        LedStatusIndicator,
        WebcamReader,
        capture_consented_photo_bytes,
    )
    from config import PiClientConfig, load_config

logger = logging.getLogger("guestra.raspberry_pi.scanner")


@dataclass
class ScanOutcome:
    """Non-PII outcome of processing a scanned QR pass at the entrance."""

    valid: bool
    mode: str
    visit_id: str | None
    visit_status: str | None
    reason: str
    photo_captured: bool = False
    message: str = ""


def decode_qr_tokens_from_frame(frame: Any) -> list[str]:
    """Decode QR code payload strings from a camera frame (or mock frame dict)."""
    if frame is None:
        return []
    if isinstance(frame, dict):
        mock_token = frame.get("token")
        return [str(mock_token).strip()] if mock_token else []

    if pyzbar is None:
        raise RuntimeError(
            "pyzbar is required to decode QR codes from webcam frames. Install raspberry_pi/requirements.txt."
        )

    decoded_objects = pyzbar.decode(frame)
    tokens: list[str] = []
    for obj in decoded_objects:
        try:
            text = obj.data.decode("utf-8").strip()
        except UnicodeDecodeError:
            continue
        if text:
            tokens.append(text)
    return tokens


class EntranceScannerRunner:
    """Coordinates QR decoding, backend verification, check-in/out, consented photo capture, and LEDs."""

    def __init__(
        self,
        *,
        config: PiClientConfig,
        api_client: GuestraPiApiClient,
        webcam: WebcamReader | None = None,
        led: LedStatusIndicator | None = None,
    ):
        self.config = config
        self.api_client = api_client
        self.webcam = webcam or WebcamReader(
            camera_index=config.camera_index,
            mock_mode=config.mock_mode,
        )
        self.led = led or LedStatusIndicator(
            enabled=config.led_enabled,
            green_pin=config.green_led_pin,
            red_pin=config.red_led_pin,
        )
        self._last_seen: dict[str, float] = {}

    def _is_in_cooldown(self, token: str) -> bool:
        now = time.monotonic()
        last = self._last_seen.get(token)
        if last is not None and (now - last) < self.config.scan_cooldown_seconds:
            return True
        self._last_seen[token] = now
        return False

    def process_token(
        self,
        token: str,
        *,
        mode: str | None = None,
        frame: Any = None,
    ) -> ScanOutcome:
        """Process a single scanned QR token in check_in or check_out mode without logging PII."""
        active_mode = (mode or self.config.mode).strip().lower()
        clean_token = (token or "").strip()
        if not clean_token:
            self.led.signal_invalid()
            return ScanOutcome(
                valid=False,
                mode=active_mode,
                visit_id=None,
                visit_status=None,
                reason="empty_token",
                message="INVALID: Empty QR token.",
            )

        if active_mode == "check_out":
            return self._handle_check_out(clean_token)
        return self._handle_check_in(clean_token, frame=frame)

    def _handle_check_in(self, token: str, *, frame: Any = None) -> ScanOutcome:
        try:
            scan_data = self.api_client.scan_qr(token)
        except ApiClientError as exc:
            self.led.signal_invalid()
            logger.warning("Scan request failed: status=%s", exc.status_code)
            return ScanOutcome(
                valid=False,
                mode="check_in",
                visit_id=None,
                visit_status=None,
                reason="backend_error",
                message="INVALID: Unable to verify QR pass with backend.",
            )

        if not scan_data.get("valid"):
            self.led.signal_invalid()
            reason = scan_data.get("reason", "rejected")
            logger.info("QR pass rejected: reason=%s", reason)
            return ScanOutcome(
                valid=False,
                mode="check_in",
                visit_id=scan_data.get("visit_id"),
                visit_status=scan_data.get("visit_status"),
                reason=reason,
                message=f"INVALID: QR pass rejected ({reason}).",
            )

        try:
            checkin_data = self.api_client.check_in(token)
        except ApiClientError as exc:
            self.led.signal_invalid()
            logger.warning("Check-in failed: status=%s", exc.status_code)
            return ScanOutcome(
                valid=False,
                mode="check_in",
                visit_id=scan_data.get("visit_id"),
                visit_status=scan_data.get("visit_status"),
                reason="checkin_failed",
                message="INVALID: Check-in could not be completed.",
            )

        visit_id = checkin_data.get("visit_id") or scan_data.get("visit_id")
        visitor_id = checkin_data.get("visitor_id") or scan_data.get("visitor_id")
        visit_status = checkin_data.get("visit_status", "CHECKED_IN")

        # Photo capture strictly gated by explicit backend confirmation of photo_consent.
        photo_consent_confirmed = bool(checkin_data.get("photo_consent", False))
        if not photo_consent_confirmed and visitor_id and not self.config.mock_mode:
            photo_consent_confirmed = self.api_client.confirm_photo_consent(visitor_id)

        photo_captured = False
        if photo_consent_confirmed and visitor_id:
            try:
                jpeg_bytes = capture_consented_photo_bytes(
                    photo_consent_confirmed=True,
                    frame=frame,
                    webcam=self.webcam,
                    mock_mode=self.config.mock_mode,
                )
                self.api_client.upload_consented_photo(visitor_id, jpeg_bytes)
                photo_captured = True
            except (PermissionError, RuntimeError, ApiClientError) as exc:
                logger.warning("Consented photo capture/upload skipped: %s", type(exc).__name__)

        self.led.signal_valid()
        logger.info(
            "Check-in valid: visit_id=%s status=%s photo_captured=%s",
            visit_id,
            visit_status,
            photo_captured,
        )
        return ScanOutcome(
            valid=True,
            mode="check_in",
            visit_id=visit_id,
            visit_status=visit_status,
            reason="ok",
            photo_captured=photo_captured,
            message=f"VALID: Checked in (visit={visit_id}, photo_captured={photo_captured}).",
        )

    def _handle_check_out(self, token: str) -> ScanOutcome:
        try:
            checkout_data = self.api_client.check_out(token)
        except ApiClientError as exc:
            self.led.signal_invalid()
            logger.warning("Check-out rejected: status=%s", exc.status_code)
            return ScanOutcome(
                valid=False,
                mode="check_out",
                visit_id=None,
                visit_status=None,
                reason="checkout_rejected",
                message="INVALID: Check-out rejected.",
            )

        visit_id = checkout_data.get("visit_id")
        visit_status = checkout_data.get("visit_status", "CHECKED_OUT")
        self.led.signal_valid()
        logger.info("Check-out valid: visit_id=%s status=%s", visit_id, visit_status)
        return ScanOutcome(
            valid=True,
            mode="check_out",
            visit_id=visit_id,
            visit_status=visit_status,
            reason="ok",
            photo_captured=False,
            message=f"VALID: Checked out (visit={visit_id}).",
        )

    def run_webcam_loop(self, *, max_iterations: int | None = None) -> None:
        """Continuously read webcam frames, decode QR tokens, and process them with backend."""
        iterations = 0
        with self.webcam:
            while max_iterations is None or iterations < max_iterations:
                iterations += 1
                frame = self.webcam.read_frame()
                if frame is None:
                    time.sleep(0.1)
                    continue

                tokens = decode_qr_tokens_from_frame(frame)
                for token in tokens:
                    if not self._is_in_cooldown(token):
                        outcome = self.process_token(token, frame=frame)
                        print(outcome.message, flush=True)

                if cv2 is not None and not self.config.mock_mode and isinstance(frame, object):
                    if (cv2.waitKey(1) & 0xFF) == ord("q"):
                        break


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )
    parser = argparse.ArgumentParser(description="GUESTRA Raspberry Pi Entrance QR Scanner")
    parser.add_argument("--mode", choices=("check_in", "check_out"), default=None)
    parser.add_argument("--mock", action="store_true", help="Run in mock mode without webcam/GPIO hardware")
    parser.add_argument("--token", default="", help="Process a single QR token and exit")
    args = parser.parse_args(argv)

    config = load_config(mode_override=args.mode, mock_override=True if args.mock else None)
    client = GuestraPiApiClient(config)
    runner = EntranceScannerRunner(config=config, api_client=client)

    try:
        if args.token:
            outcome = runner.process_token(args.token)
            print(outcome.message)
            return 0 if outcome.valid else 1

        if config.mock_mode:
            print("GUESTRA Pi Mock Scanner ready. Enter QR token (or 'quit' to exit):")
            for line in sys.stdin:
                text = line.strip()
                if not text or text.lower() in ("quit", "exit"):
                    break
                outcome = runner.process_token(text)
                print(outcome.message, flush=True)
            return 0

        runner.run_webcam_loop()
        return 0
    finally:
        runner.led.close()


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
