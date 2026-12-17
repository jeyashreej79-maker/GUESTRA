"""Environment-based configuration for the GUESTRA Raspberry Pi entrance client."""

from dataclasses import dataclass
import os
from pathlib import Path

try:
    from dotenv import load_dotenv
except ImportError:  # pragma: no cover
    load_dotenv = None


VALID_MODES = ("check_in", "check_out")


def _parse_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in ("1", "true", "yes", "on")


@dataclass(frozen=True)
class PiClientConfig:
    """Runtime settings loaded strictly from environment variables."""

    backend_url: str
    username: str
    password: str
    mode: str = "check_in"
    mock_mode: bool = False
    camera_index: int = 0
    request_timeout_seconds: float = 10.0
    max_retries: int = 3
    retry_backoff_seconds: float = 0.5
    scan_cooldown_seconds: float = 3.0
    led_enabled: bool = False
    green_led_pin: int = 17
    red_led_pin: int = 27

    def validate(self) -> None:
        if not self.backend_url.startswith(("http://", "https://")):
            raise ValueError("GUESTRA_BACKEND_URL must start with http:// or https://.")
        if self.mode not in VALID_MODES:
            raise ValueError(f"GUESTRA_PI_MODE must be one of {VALID_MODES}.")
        if not self.mock_mode and (not self.username or not self.password):
            raise ValueError(
                "GUESTRA_PI_USERNAME and GUESTRA_PI_PASSWORD environment variables are required."
            )
        if self.request_timeout_seconds <= 0:
            raise ValueError("GUESTRA_PI_REQUEST_TIMEOUT must be positive.")
        if self.max_retries < 0:
            raise ValueError("GUESTRA_PI_MAX_RETRIES cannot be negative.")


def load_config(*, env_file: str | Path | None = None, mode_override: str | None = None, mock_override: bool | None = None) -> PiClientConfig:
    """Load Raspberry Pi client configuration from .env (if present) and environment variables."""
    if load_dotenv is not None:
        if env_file:
            load_dotenv(env_file)
        else:
            root_env = Path(__file__).resolve().parent.parent / ".env"
            if root_env.exists():
                load_dotenv(root_env)

    backend_url = (os.getenv("GUESTRA_BACKEND_URL") or "http://localhost:8000").strip().rstrip("/")
    username = (os.getenv("GUESTRA_PI_USERNAME") or "").strip()
    password = os.getenv("GUESTRA_PI_PASSWORD") or ""
    mode = (mode_override or os.getenv("GUESTRA_PI_MODE") or "check_in").strip().lower()
    mock_mode = (
        mock_override
        if mock_override is not None
        else _parse_bool(os.getenv("GUESTRA_PI_MOCK_MODE"), default=False)
    )

    cfg = PiClientConfig(
        backend_url=backend_url,
        username=username,
        password=password,
        mode=mode,
        mock_mode=mock_mode,
        camera_index=int(os.getenv("GUESTRA_PI_CAMERA_INDEX", "0")),
        request_timeout_seconds=float(os.getenv("GUESTRA_PI_REQUEST_TIMEOUT", "10.0")),
        max_retries=int(os.getenv("GUESTRA_PI_MAX_RETRIES", "3")),
        retry_backoff_seconds=float(os.getenv("GUESTRA_PI_RETRY_BACKOFF", "0.5")),
        scan_cooldown_seconds=float(os.getenv("GUESTRA_PI_SCAN_COOLDOWN", "3.0")),
        led_enabled=_parse_bool(os.getenv("GUESTRA_PI_LED_ENABLED"), default=False),
        green_led_pin=int(os.getenv("GUESTRA_PI_GREEN_LED_PIN", "17")),
        red_led_pin=int(os.getenv("GUESTRA_PI_RED_LED_PIN", "27")),
    )
    cfg.validate()
    return cfg
