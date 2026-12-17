"""Tests for AI PDF Upload, 14-Field Profile Extraction, Welcome Speech, Arrival, and Privacy."""

from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate
from PIL import Image, ImageDraw, ImageFont
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.ai_services.gemini_service import (
    PDF_PROFILE_FIELD_NAMES,
    GeminiService,
    extract_pdf_guest_profile,
    generate_welcome_speech,
)
from apps.ai_services.models import PdfExtractionJob, WelcomeAudioCache
from apps.ai_services.tts_service import TTSUnavailableError
from apps.consents.models import DataRequest
from apps.consents.services import create_data_request, resolve_data_request
from apps.visitors.models import Visitor
from apps.visits.models import Visit


def _build_sample_multipage_pdf() -> bytes:
    """Create a real multi-page sample guest PDF document in memory via ReportLab."""
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter)
    styles = getSampleStyleSheet()
    story = [
        Paragraph("Dr. Karthik Subramanian", styles["Title"]),
        Paragraph("Email: karthik.subramanian@nanogrid.example", styles["Normal"]),
        Paragraph("LinkedIn: https://linkedin.com/in/karthik-subramanian", styles["Normal"]),
        Paragraph("GitHub: https://github.com/karthik-subramanian", styles["Normal"]),
        Paragraph("Job Role: Principal Power Systems Architect", styles["Normal"]),
        Paragraph("Current Designation: Chief Microgrid Scientist", styles["Normal"]),
        Paragraph("Company / Organization: Bharat Clean Energy Labs", styles["Normal"]),
        Paragraph(
            "Current Professional Position: Head of Autonomous Microgrid Research",
            styles["Normal"],
        ),
        PageBreak(),
        Paragraph("Professional Experience: 12 years leading smart grid telemetry and inverter controls.", styles["Normal"]),
        Paragraph("Major Achievements: IEEE Smart Grid Best Paper Award 2025; 4 granted patents.", styles["Normal"]),
        Paragraph("Skills and Specializations: Smart Grids, Power Electronics, Embedded AI, Edge Telemetry", styles["Normal"]),
        Paragraph("Projects and Contributions: OpenGrid Controller, SolarSync Rural Microgrid", styles["Normal"]),
        Paragraph("Educational Qualification: Ph.D. in Electrical Engineering, IIT Madras", styles["Normal"]),
        Paragraph("Awards and Certifications: Senior IEEE Member; Certified Energy Manager", styles["Normal"]),
    ]
    doc.build(story)
    return buffer.getvalue()


def _build_scanned_image_pdf() -> bytes:
    """Create a real scanned-style image-only PDF (no selectable text stream) for OCR verification."""
    img = Image.new("RGB", (1400, 900), color="white")
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default(size=28) if hasattr(ImageFont, "load_default") else None
    lines = [
        "Dr. Meenakshi Sundaram",
        "Email: meenakshi@quantumgrid.example",
        "Current Designation: Director of Grid AI",
        "Company / Organization: QuantumGrid Research",
        "Major Achievements: National Energy Innovation Prize 2025",
        "Educational Qualification: Ph.D. in Power Systems",
    ]
    y = 70
    for line in lines:
        draw.text((70, y), line, fill="black", font=font)
        y += 85

    img_buf = BytesIO()
    img.save(img_buf, format="PNG")
    img_buf.seek(0)

    pdf_buf = BytesIO()
    c = canvas.Canvas(pdf_buf, pagesize=(1400, 900))
    c.drawImage(ImageReader(img_buf), 0, 0, width=1400, height=900)
    c.showPage()
    c.save()
    return pdf_buf.getvalue()


class FakePdfGeminiProvider:
    def __init__(self, payload: dict):
        self.payload = payload

    def generate_json_from_pdf(self, **kwargs):
        return self.payload

    def generate_json(self, **kwargs):
        return self.payload


class PdfProfileAndWelcomeWorkflowTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="pdf_admin",
            email="pdf_admin@example.test",
            password="StrongPassword123!",
            role=User.Role.ADMIN,
        )
        self.security = User.objects.create_user(
            username="pdf_security",
            email="pdf_security@example.test",
            password="StrongPassword123!",
            role=User.Role.SECURITY_STAFF,
        )
        self.sample_pdf_bytes = _build_sample_multipage_pdf()

    def test_extract_pdf_profile_uses_gemini_without_inventing_missing_fields(self):
        partial_response = {
            "full_name": "Dr. Karthik Subramanian",
            "email": "karthik.subramanian@nanogrid.example",
            "linkedin_profile": "https://linkedin.com/in/karthik-subramanian",
            "github_profile": None,
            "job_role": "Principal Power Systems Architect",
            "current_designation": "Chief Microgrid Scientist",
            "organization": "Bharat Clean Energy Labs",
            "professional_experience": "12 years in smart grid telemetry",
            "major_achievements": "IEEE Smart Grid Best Paper Award 2025",
            "skills_specializations": "Smart Grids, Embedded AI",
            "projects_contributions": None,
            "educational_qualification": "Ph.D. IIT Madras",
            "awards_certifications": "Not Available",
            "current_professional_position": "Head of Autonomous Microgrid Research",
            "phone": None,
            "host_name": None,
            "visit_purpose": None,
            "ocr_used": False,
        }
        svc = GeminiService(provider=FakePdfGeminiProvider(partial_response))
        result = extract_pdf_guest_profile(
            pdf_bytes=self.sample_pdf_bytes,
            filename="karthik_profile.pdf",
            page_count=2,
            extracted_text="",
            is_scanned=False,
            service=svc,
        )

        self.assertEqual(result["pdf_filename"], "karthik_profile.pdf")
        self.assertEqual(result["page_count"], 2)
        self.assertEqual(result["extracted_fields"]["full_name"], "Dr. Karthik Subramanian")
        self.assertIsNone(result["extracted_fields"]["github_profile"])
        self.assertEqual(result["display_fields"]["github_profile"], "Not Available")
        self.assertEqual(result["display_fields"]["awards_certifications"], "Not Available")
        self.assertIn("github_profile", result["missing_fields"])
        self.assertIn("projects_contributions", result["missing_fields"])
        self.assertTrue(result["needs_admin_approval"])

    def test_extract_pdf_endpoint_rejects_invalid_file_and_supports_multipage_sample_pdf(self):
        with TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                bad_file = SimpleUploadedFile(
                    "malware.txt",
                    b"not a pdf",
                    content_type="text/plain",
                )
                bad_res = self.client.post(
                    "/api/ai/extract-pdf-profile/",
                    {"pdf": bad_file},
                    format="multipart",
                )
                self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

                good_file = SimpleUploadedFile(
                    "guest_resume_multipage.pdf",
                    self.sample_pdf_bytes,
                    content_type="application/pdf",
                )
                res = self.client.post(
                    "/api/ai/extract-pdf-profile/",
                    {"pdf": good_file, "language": "en"},
                    format="multipart",
                )
                self.assertEqual(res.status_code, status.HTTP_202_ACCEPTED)
                job_data = res.json()
                self.assertTrue(job_data["job_id"])
                self.assertEqual(job_data["status"], PdfExtractionJob.Status.COMPLETED)

                poll_res = self.client.get(job_data["poll_url"])
                self.assertEqual(poll_res.status_code, status.HTTP_200_OK)
                data = poll_res.json()["result"]
                self.assertEqual(data["pdf_filename"], "guest_resume_multipage.pdf")
                self.assertEqual(data["page_count"], 2)
                self.assertEqual(data["extracted_fields"]["full_name"], "Dr. Karthik Subramanian")
                self.assertEqual(data["extracted_fields"]["email"], "karthik.subramanian@nanogrid.example")
                self.assertEqual(
                    data["extracted_fields"]["organization"],
                    "Bharat Clean Energy Labs",
                )
                self.assertIn("extracted_json", data)
                self.assertIsInstance(data["extracted_json"]["achievements"], list)
                self.assertIsInstance(data["extracted_json"]["skills"], list)
                self.assertTrue(data["temporary_pdf_id"])
                self.assertTrue(data["temporary_pdf_token"])
                for key in PDF_PROFILE_FIELD_NAMES:
                    self.assertIn(key, data["display_fields"])

    def test_scanned_image_pdf_triggers_real_ocr_extraction(self):
        scanned_pdf = _build_scanned_image_pdf()
        with TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                scanned_file = SimpleUploadedFile(
                    "scanned_guest_badge.pdf",
                    scanned_pdf,
                    content_type="application/pdf",
                )
                res = self.client.post(
                    "/api/ai/extract-pdf-profile/?sync=1",
                    {"pdf": scanned_file, "language": "en"},
                    format="multipart",
                )
                self.assertEqual(res.status_code, status.HTTP_200_OK)
                data = res.json()
                self.assertTrue(data["ocr_used"])
                self.assertEqual(data["page_count"], 1)
                self.assertIn("Meenakshi", data["extracted_fields"]["full_name"] or "")
                self.assertIn("QuantumGrid", data["extracted_fields"]["organization"] or "")

    def test_welcome_audio_tts_cache_and_browser_fallback(self):
        with TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                fake_timings = [
                    {"index": 0, "text": "Good Morning, Dr. Karthik Subramanian!", "start": 0.0, "end": 2.4},
                    {"index": 1, "text": "A very warm welcome to iGRID Laboratory.", "start": 2.4, "end": 5.0},
                ]
                with patch(
                    "apps.ai_services.tts_service._synthesize_with_edge_tts",
                    return_value=(b"ID3MOCKMP3DATA", 5.0, fake_timings),
                ) as mock_edge:
                    payload = {
                        "text": "Good Morning, Dr. Karthik Subramanian! A very warm welcome to iGRID Laboratory.",
                        "language": "en",
                        "voice": "en-IN-NeerjaNeural",
                        "approved_by_admin": True,
                    }
                    first = self.client.post("/api/ai/generate-welcome-audio/", payload, format="json")
                    self.assertEqual(first.status_code, status.HTTP_200_OK)
                    first_json = first.json()
                    self.assertFalse(first_json["cached"])
                    self.assertFalse(first_json["fallback_to_browser_tts"])
                    self.assertEqual(first_json["engine"], "edge_tts")
                    self.assertEqual(len(first_json["sentence_timings"]), 2)
                    self.assertEqual(mock_edge.call_count, 1)

                    second = self.client.post("/api/ai/generate-welcome-audio/", payload, format="json")
                    self.assertEqual(second.status_code, status.HTTP_200_OK)
                    self.assertTrue(second.json()["cached"])
                    self.assertEqual(mock_edge.call_count, 1)
                    self.assertEqual(WelcomeAudioCache.objects.count(), 1)

                    audio_stream = self.client.get(first_json["audio_url"])
                    self.assertEqual(audio_stream.status_code, status.HTTP_200_OK)
                    self.assertEqual(audio_stream.getvalue(), b"ID3MOCKMP3DATA")

                with (
                    patch("apps.ai_services.tts_service._synthesize_with_edge_tts", side_effect=RuntimeError("offline")),
                    patch("apps.ai_services.tts_service._synthesize_with_gemini_tts", side_effect=TTSUnavailableError("no key")),
                    patch("apps.ai_services.tts_service._synthesize_with_gtts", side_effect=RuntimeError("offline")),
                ):
                    fb = self.client.post(
                        "/api/ai/generate-welcome-audio/",
                        {
                            "text": "Vanakkam! Welcome to iGRID Laboratory.",
                            "language": "ta",
                            "voice": "ta-IN-PallaviNeural",
                            "approved_by_admin": True,
                        },
                        format="json",
                    )
                    self.assertEqual(fb.status_code, status.HTTP_200_OK)
                    self.assertTrue(fb.json()["fallback_to_browser_tts"])
                    self.assertGreaterEqual(len(fb.json()["sentence_timings"]), 1)

    def test_welcome_speech_requires_admin_approval_and_supports_english_and_tamil(self):
        unapproved = self.client.post(
            "/api/ai/generate-welcome-speech/",
            {
                "approved_by_admin": False,
                "language": "en",
                "approved_profile": {"full_name": "Dr. Karthik Subramanian"},
            },
            format="json",
        )
        self.assertEqual(unapproved.status_code, status.HTTP_400_BAD_REQUEST)

        en_res = self.client.post(
            "/api/ai/generate-welcome-speech/",
            {
                "approved_by_admin": True,
                "language": "en",
                "greeting_period": "Morning",
                "approved_profile": {
                    "full_name": "Dr. Karthik Subramanian",
                    "email": "karthik.subramanian@nanogrid.example",
                    "phone": "+91-9876543210",
                    "current_designation": "Chief Microgrid Scientist",
                    "organization": "Bharat Clean Energy Labs",
                    "skills_specializations": "Smart Grids, Embedded AI",
                    "major_achievements": "IEEE Best Paper Award 2025; 4 Granted Patents; Clean Grid Medal",
                    "projects_contributions": "Not Available",
                },
            },
            format="json",
        )
        self.assertEqual(en_res.status_code, status.HTTP_200_OK)
        speech_en = en_res.json()["welcome_speech"]
        self.assertIn("Dr. Karthik Subramanian", speech_en)
        self.assertIn("iGRID Laboratory", speech_en)
        self.assertNotIn("Not Available", speech_en)
        self.assertNotIn("nanogrid.example", speech_en)
        self.assertNotIn("9876543210", speech_en)
        self.assertNotIn("Clean Grid Medal", speech_en)

        ta_res = self.client.post(
            "/api/ai/generate-welcome-speech/",
            {
                "approved_by_admin": True,
                "language": "ta",
                "approved_profile": {
                    "full_name": "Dr. Karthik Subramanian",
                    "current_designation": "Chief Microgrid Scientist",
                    "organization": "Bharat Clean Energy Labs",
                },
            },
            format="json",
        )
        self.assertEqual(ta_res.status_code, status.HTTP_200_OK)
        speech_ta = ta_res.json()["welcome_speech"]
        self.assertIn("Dr. Karthik Subramanian", speech_ta)
        self.assertIn("iGRID ஆய்வகத்திற்கு", speech_ta)

    def test_end_to_end_pdf_registration_approval_arrival_history_and_anonymization(self):
        with TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                # 1. Upload PDF and extract profile (async job + poll)
                pdf_file = SimpleUploadedFile(
                    "karthik_cv.pdf",
                    self.sample_pdf_bytes,
                    content_type="application/pdf",
                )
                extract_res = self.client.post(
                    "/api/ai/extract-pdf-profile/",
                    {"pdf": pdf_file, "language": "en"},
                    format="multipart",
                )
                self.assertEqual(extract_res.status_code, status.HTTP_202_ACCEPTED)
                poll_res = self.client.get(extract_res.json()["poll_url"])
                self.assertEqual(poll_res.status_code, status.HTTP_200_OK)
                ext = poll_res.json()["result"]

                # 2. Generate grounded welcome speech after admin approval
                speech_res = generate_welcome_speech(
                    approved_profile=ext["extracted_fields"],
                    approved_by_admin=True,
                    language="en",
                )

                # 3. Register visitor with staged PDF, 14 fields, speech, audio prefs, schedule
                self.client.force_authenticate(user=self.admin)
                reg_res = self.client.post(
                    "/api/visitors/register/",
                    {
                        **{k: (v or "") for k, v in ext["extracted_fields"].items()},
                        "host_name": "Dr. Meera",
                        "purpose": "Microgrid Collaboration",
                        "scheduled_date": "2026-12-20",
                        "scheduled_time": "10:30:00",
                        "profile_source": Visitor.ProfileSource.GEMINI_EXTRACTED,
                        "field_sources": ext["field_sources"],
                        "extracted_profile_data": ext["display_fields"],
                        "temporary_pdf_id": ext["temporary_pdf_id"],
                        "temporary_pdf_token": ext["temporary_pdf_token"],
                        "pdf_document_name": ext["pdf_filename"],
                        "pdf_page_count": ext["page_count"],
                        "ai_extraction_approved": True,
                        "welcome_speech_text": speech_res["welcome_speech"],
                        "welcome_speech_approved": True,
                        "audio_preferences": {
                            "language": "en",
                            "rate": 0.96,
                            "auto_play_on_arrival": True,
                        },
                        "data_processing_consent": True,
                        "voice_processing_consent": True,
                        "photo_consent": False,
                    },
                    format="json",
                )
                self.assertEqual(reg_res.status_code, status.HTTP_201_CREATED)
                visitor_id = reg_res.json()["visitor"]["id"]
                visit_id = reg_res.json()["visit"]["id"]
                self.assertTrue(reg_res.json()["visitor"]["has_pdf"])
                self.assertEqual(reg_res.json()["visitor"]["pdf_page_count"], 2)

                # 4. Authorized staff can download/preview stored PDF
                pdf_get_res = self.client.get(f"/api/visitors/{visitor_id}/pdf/")
                self.assertEqual(pdf_get_res.status_code, status.HTTP_200_OK)
                self.assertEqual(pdf_get_res["Content-Type"], "application/pdf")

                # 5. Admin approves & issues QR pass
                approve_res = self.client.post(
                    f"/api/v1/visits/{visit_id}/approve/",
                    {"issue_qr": True},
                    format="json",
                )
                self.assertEqual(approve_res.status_code, status.HTTP_200_OK)
                qr_token = approve_res.json()["qr_pass"]["secure_token"]

                # 6. Reception queue lists scheduled appointment; confirm-arrival plays once & prevents duplicate announcement
                self.client.force_authenticate(user=self.security)
                queue_res = self.client.get("/api/v1/visits/reception-queue/")
                self.assertEqual(queue_res.status_code, status.HTTP_200_OK)
                self.assertTrue(any(item["visit_id"] == str(visit_id) for item in queue_res.json()["results"]))

                with patch(
                    "apps.visits.views.get_or_create_welcome_audio",
                    side_effect=TTSUnavailableError("test-offline"),
                ):
                    confirm_1 = self.client.post(f"/api/v1/visits/{visit_id}/confirm-arrival/")
                self.assertEqual(confirm_1.status_code, status.HTTP_200_OK)
                self.assertFalse(confirm_1.json()["already_announced"])
                arrival = confirm_1.json()["guest_arrival_profile"]
                self.assertTrue(arrival["arrival_confirmed"])
                self.assertTrue(arrival["welcome_announced"])
                self.assertTrue(arrival["welcome_speech_approved"])
                self.assertIn("Dr. Karthik Subramanian", arrival["welcome_speech_text"])
                self.assertEqual(arrival["pdf_document_name"], "karthik_cv.pdf")

                # Second arrival confirmation must be blocked from duplicate announcement
                confirm_2 = self.client.post(f"/api/v1/visits/{visit_id}/confirm-arrival/")
                self.assertEqual(confirm_2.status_code, status.HTTP_200_OK)
                self.assertTrue(confirm_2.json()["already_announced"])

                # Check-in by QR remains consistent as well
                checkin_res = self.client.post(
                    "/api/security/check-in/",
                    {"token": qr_token, "visit_id": visit_id},
                    format="json",
                )
                self.assertEqual(checkin_res.status_code, status.HTTP_400_BAD_REQUEST)  # already checked in via confirm-arrival

                # 7. Mark welcome speech played reports already_announced=True cleanly
                played_res = self.client.post(f"/api/v1/visits/{visit_id}/mark-welcome-played/")
                self.assertEqual(played_res.status_code, status.HTTP_200_OK)
                self.assertTrue(played_res.json()["already_announced"])

                # 8. Dashboard KPIs, Visitor History, and CSV export show PDF, speech, schedule, and arrival status
                self.client.force_authenticate(user=self.admin)
                summary_res = self.client.get("/api/staff/dashboard/summary/")
                self.assertEqual(summary_res.status_code, status.HTTP_200_OK)
                summary = summary_res.json()
                self.assertEqual(summary["total_visits"], 1)
                self.assertEqual(summary["arrived_visits"], 1)
                self.assertEqual(summary["completed_welcomes"], 1)

                csv_res = self.client.get("/api/staff/dashboard/export/csv/")
                self.assertEqual(csv_res.status_code, status.HTTP_200_OK)
                self.assertIn("text/csv", csv_res["Content-Type"])
                csv_text = csv_res.content.decode("utf-8")
                self.assertIn("karthik_cv.pdf", csv_text)
                self.assertIn("Announced", csv_text)

                history_res = self.client.get(f"/api/staff/dashboard/visitors/{visitor_id}/history/")
                self.assertEqual(history_res.status_code, status.HTTP_200_OK)
                hist_data = history_res.json()
                self.assertEqual(hist_data["visitor"]["pdf_document_name"], "karthik_cv.pdf")
                self.assertTrue(hist_data["visit_history"][0]["arrival_confirmed"])
                self.assertIsNotNone(hist_data["visit_history"][0]["welcome_played_at"])

                # 9. Anonymization deletes stored PDF and clears extracted profile fields
                visitor_obj = Visitor.objects.get(id=visitor_id)
                stored_pdf_abs = Path(tmp_media) / visitor_obj.pdf_document_path
                self.assertTrue(stored_pdf_abs.is_file())
                req = create_data_request(
                    visitor=visitor_obj,
                    request_type=DataRequest.RequestType.DELETION,
                    reason="Guest requested deletion",
                )
                resolve_data_request(
                    data_request=req,
                    new_status=DataRequest.Status.COMPLETED,
                    actor=self.admin,
                )
                visitor_obj.refresh_from_db()
                self.assertEqual(visitor_obj.status, Visitor.Status.ANONYMIZED)
                self.assertEqual(visitor_obj.pdf_document_path, "")
                self.assertEqual(visitor_obj.linkedin_profile, "")
                self.assertFalse(stored_pdf_abs.exists())
