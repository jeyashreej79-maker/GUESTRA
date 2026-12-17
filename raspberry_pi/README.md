# GUESTRA Raspberry Pi Entrance Client

Python entrance scanner client for **iGrid Laboratory** using OpenCV, `pyzbar`, and `requests`.

## Security & Privacy Guarantees

- Sends **only** the opaque signed QR token (`v1.<id>.<nonce>.<sig>`) to the Django backend for validation.
- Never stores visitor photos permanently on the Raspberry Pi (consented photos are encoded in memory and uploaded straight to protected backend storage).
- Captures a visitor photo **only** when the backend explicitly confirms `photo_consent: true` during check-in.
- Uses **no facial recognition** or automatic person matching.
- Never logs personal data (`full_name`, `email`, `phone`), passwords, or raw QR tokens.
- Reads backend URL and security credentials strictly from environment variables.

## Files

- `config.py`: Loads settings from `.env` / environment variables.
- `api_client.py`: JWT-authenticated HTTP client with timeouts, token refresh, and exponential-backoff retries.
- `camera_capture.py`: OpenCV webcam reader, consent-guarded in-memory JPEG capture, and optional GPIO green/red LED indicator.
- `qr_scanner.py`: `pyzbar` QR decoder and `check_in` / `check_out` entrance workflow runner.
- `requirements.txt`: Python dependencies (`opencv-python`, `pyzbar`, `requests`, `python-dotenv`).
- `tests/`: Unit tests using mocks (no webcam or GPIO hardware required).

## Environment Variables

```bash
GUESTRA_BACKEND_URL=http://localhost:8000
GUESTRA_PI_USERNAME=security_gate_01
GUESTRA_PI_PASSWORD=replace-with-strong-password
GUESTRA_PI_MODE=check_in          # check_in | check_out
GUESTRA_PI_MOCK_MODE=false        # true for local dev without webcam/GPIO
GUESTRA_PI_REQUEST_TIMEOUT=10.0
GUESTRA_PI_MAX_RETRIES=3
GUESTRA_PI_RETRY_BACKOFF=0.5
GUESTRA_PI_CAMERA_INDEX=0
GUESTRA_PI_LED_ENABLED=false
GUESTRA_PI_GREEN_LED_PIN=17
GUESTRA_PI_RED_LED_PIN=27
```

## Running Locally (Mock Mode)

```bash
# Single token check-in (simulated consent via 'photook')
python -m raspberry_pi.qr_scanner --mock --mode check_in --token v1.demo.photook

# Interactive mock scanner
python -m raspberry_pi.qr_scanner --mock --mode check_out
```

## Running Tests

```bash
python -m unittest discover -s raspberry_pi/tests -v
```
