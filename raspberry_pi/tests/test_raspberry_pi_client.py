import logging
import os
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import requests

from raspberry_pi.api_client import ApiClientError, GuestraPiApiClient
from raspberry_pi.camera_capture import (
    LedStatusIndicator,
    capture_consented_photo_bytes,
    detect_person_presence_in_frame,
)
from raspberry_pi.config import PiClientConfig, load_config
from raspberry_pi.qr_scanner import (
    EntranceScannerRunner,
    decode_qr_tokens_from_frame,
)


def _mock_response(status_code: int, json_data: dict | None = None):
    resp = MagicMock(spec=requests.Response)
    resp.status_code = status_code
    resp.json.return_value = json_data if json_data is not None else {}
    return resp


class ConfigTests(unittest.TestCase):
    def test_requires_credentials_when_not_mock(self):
        with patch.dict(
            os.environ,
            {
                "GUESTRA_BACKEND_URL": "http://localhost:8000",
                "GUESTRA_PI_USERNAME": "",
                "GUESTRA_PI_PASSWORD": "",
                "GUESTRA_PI_MOCK_MODE": "false",
            },
            clear=False,
        ):
            with self.assertRaises(ValueError):
                load_config()

    def test_loads_env_settings_in_mock_mode(self):
        with patch.dict(
            os.environ,
            {
                "GUESTRA_BACKEND_URL": "https://lab.example/",
                "GUESTRA_PI_MODE": "check_out",
                "GUESTRA_PI_MOCK_MODE": "true",
                "GUESTRA_PI_REQUEST_TIMEOUT": "7.5",
                "GUESTRA_PI_MAX_RETRIES": "2",
            },
            clear=False,
        ):
            cfg = load_config()
            self.assertEqual(cfg.backend_url, "https://lab.example")
            self.assertEqual(cfg.mode, "check_out")
            self.assertTrue(cfg.mock_mode)
            self.assertEqual(cfg.request_timeout_seconds, 7.5)
            self.assertEqual(cfg.max_retries, 2)


class ApiClientTests(unittest.TestCase):
    def setUp(self):
        self.cfg = PiClientConfig(
            backend_url="http://localhost:8000",
            username="gate_user",
            password="SecretPassword!99",
            max_retries=2,
            retry_backoff_seconds=0.0,
            request_timeout_seconds=5.0,
        )

    def test_retries_on_timeout_and_503_and_sends_only_token_without_logging_pii(self):
        session = MagicMock(spec=requests.Session)
        session.request.side_effect = [
            _mock_response(200, {"access": "acc-1", "refresh": "ref-1"}),
            requests.Timeout("timed out"),
            _mock_response(503, {"detail": "Service unavailable"}),
            _mock_response(
                200,
                {
                    "valid": True,
                    "reason": "ok",
                    "visit_id": "vis-100",
                    "visitor_id": "v-100",
                    "photo_consent": False,
                    "qr_pass": {"visitor_name": "Secret Guest Name"},
                },
            ),
        ]

        client = GuestraPiApiClient(self.cfg, session=session)
        with self.assertLogs("guestra.raspberry_pi.api", level="INFO") as captured:
            res = client.scan_qr("v1.passid.nonce.sig")

        self.assertTrue(res["valid"])
        # Verify scan call sent ONLY {"token": ...} with configured timeout
        scan_call = session.request.call_args_list[-1]
        self.assertEqual(scan_call.kwargs["json"], {"token": "v1.passid.nonce.sig"})
        self.assertEqual(scan_call.kwargs["timeout"], 5.0)

        joined_logs = "\n".join(captured.output)
        self.assertNotIn("Secret Guest Name", joined_logs)
        self.assertNotIn("SecretPassword!99", joined_logs)
        self.assertNotIn("v1.passid.nonce.sig", joined_logs)

    def test_refreshes_token_on_401(self):
        session = MagicMock(spec=requests.Session)
        session.request.side_effect = [
            _mock_response(200, {"access": "expired-acc", "refresh": "ref-1"}),
            _mock_response(401, {"detail": "Token expired"}),
            _mock_response(200, {"access": "fresh-acc", "refresh": "ref-2"}),
            _mock_response(200, {"valid": True, "reason": "ok"}),
        ]

        client = GuestraPiApiClient(self.cfg, session=session)
        res = client.scan_qr("v1.abc.def.ghi")
        self.assertTrue(res["valid"])
        self.assertEqual(client._access_token, "fresh-acc")


class CameraAndScannerTests(unittest.TestCase):
    def setUp(self):
        self.cfg = PiClientConfig(
            backend_url="http://localhost:8000",
            username="gate_user",
            password="SecretPassword!99",
            mock_mode=False,
        )

    def test_camera_capture_blocks_when_consent_is_false_and_never_writes_to_disk(self):
        with self.assertRaises(PermissionError):
            capture_consented_photo_bytes(
                photo_consent_confirmed=False,
                frame={"mock_frame": True},
                mock_mode=True,
            )

        with tempfile.TemporaryDirectory() as tmp_dir:
            before_files = set(os.listdir(tmp_dir))
            jpg_bytes = capture_consented_photo_bytes(
                photo_consent_confirmed=True,
                frame={"mock_frame": True},
                mock_mode=True,
            )
            self.assertTrue(jpg_bytes.startswith(b"\xff\xd8"))
            self.assertEqual(set(os.listdir(tmp_dir)), before_files)

    def test_check_in_captures_photo_only_when_backend_confirms_consent(self):
        api_client = MagicMock(spec=GuestraPiApiClient)
        led = LedStatusIndicator(enabled=False)

        # Case 1: photo_consent=False -> NO photo captured or uploaded
        api_client.scan_qr.return_value = {
            "valid": True,
            "reason": "ok",
            "visit_id": "visit-1",
            "visitor_id": "visitor-1",
            "photo_consent": False,
        }
        api_client.check_in.return_value = {
            "visit_id": "visit-1",
            "visitor_id": "visitor-1",
            "photo_consent": False,
            "visit_status": "CHECKED_IN",
            "visitor_name": "Hidden Guest",
        }
        api_client.confirm_photo_consent.return_value = False

        runner = EntranceScannerRunner(
            config=PiClientConfig(
                backend_url="http://localhost:8000",
                username="u",
                password="p",
                mock_mode=True,
            ),
            api_client=api_client,
            led=led,
        )

        with self.assertLogs("guestra.raspberry_pi.scanner", level="INFO") as logs:
            no_photo_outcome = runner.process_token("v1.token.1")

        self.assertTrue(no_photo_outcome.valid)
        self.assertFalse(no_photo_outcome.photo_captured)
        self.assertEqual(led.last_signal, "GREEN")
        api_client.upload_consented_photo.assert_not_called()
        self.assertNotIn("Hidden Guest", "\n".join(logs.output))

        # Case 2: photo_consent=True -> captures in-memory photo and uploads to backend
        api_client.check_in.return_value = {
            "visit_id": "visit-2",
            "visitor_id": "visitor-2",
            "photo_consent": True,
            "visit_status": "CHECKED_IN",
        }
        with_photo_outcome = runner.process_token("v1.token.2")
        self.assertTrue(with_photo_outcome.valid)
        self.assertTrue(with_photo_outcome.photo_captured)
        api_client.upload_consented_photo.assert_called_once()

    def test_invalid_token_and_check_out_mode(self):
        api_client = MagicMock(spec=GuestraPiApiClient)
        led = LedStatusIndicator(enabled=False)
        runner = EntranceScannerRunner(
            config=PiClientConfig(
                backend_url="http://localhost:8000",
                username="u",
                password="p",
                mock_mode=True,
            ),
            api_client=api_client,
            led=led,
        )

        # Invalid token triggers RED LED and skips check-in & photo
        api_client.scan_qr.return_value = {"valid": False, "reason": "expired"}
        bad_outcome = runner.process_token("v1.expired.tok")
        self.assertFalse(bad_outcome.valid)
        self.assertEqual(led.last_signal, "RED")
        api_client.check_in.assert_not_called()

        # Check-out mode calls check_out, sets GREEN LED, never captures photo
        api_client.check_out.return_value = {
            "visit_id": "visit-9",
            "visit_status": "CHECKED_OUT",
        }
        out_outcome = runner.process_token("v1.valid.tok", mode="check_out")
        self.assertTrue(out_outcome.valid)
        self.assertEqual(out_outcome.visit_status, "CHECKED_OUT")
        self.assertFalse(out_outcome.photo_captured)
        self.assertEqual(led.last_signal, "GREEN")

        # Check-out error triggers RED LED
        api_client.check_out.side_effect = ApiClientError("Already checked out", status_code=400)
        err_out = runner.process_token("v1.reused.tok", mode="check_out")
        self.assertFalse(err_out.valid)
        self.assertEqual(led.last_signal, "RED")

    def test_decode_qr_tokens_from_mock_and_pyzbar(self):
        self.assertEqual(
            decode_qr_tokens_from_frame({"token": "v1.mock.token"}),
            ["v1.mock.token"],
        )
        fake_obj = MagicMock()
        fake_obj.data = b"v1.real.qr.token"
        with patch("raspberry_pi.qr_scanner.pyzbar") as mock_pyzbar:
            mock_pyzbar.decode.return_value = [fake_obj]
            self.assertEqual(decode_qr_tokens_from_frame(object()), ["v1.real.qr.token"])

    def test_detect_person_presence_in_frame_mock_mode(self):
        single = detect_person_presence_in_frame(
            {"person_present": True, "person_count": 1}, mock_mode=True
        )
        self.assertTrue(single["person_detected"])
        self.assertFalse(single["multiple_people"])

        multi = detect_person_presence_in_frame(
            {"person_present": True, "person_count": 2}, mock_mode=True
        )
        self.assertTrue(multi["person_detected"])
        self.assertTrue(multi["multiple_people"])


if __name__ == "__main__":
    unittest.main()
