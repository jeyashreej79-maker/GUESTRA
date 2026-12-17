"""Tests for combined frontend SPA and backend API routing on a single origin."""

from pathlib import Path
import tempfile

from django.test import SimpleTestCase, override_settings


class CombinedOriginSPARoutingTests(SimpleTestCase):
    """Verify Django serves the built SPA alongside API routes safely."""

    def test_spa_routes_and_assets_served_while_api_and_media_isolated(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            dist_dir = Path(tmpdir)
            assets_dir = dist_dir / "assets"
            assets_dir.mkdir(parents=True, exist_ok=True)
            (dist_dir / "index.html").write_text(
                "<!doctype html><html><body><div id='root'>GUESTRA</div></body></html>",
                encoding="utf-8",
            )
            (assets_dir / "app.js").write_text("console.log('guestra');", encoding="utf-8")

            with override_settings(FRONTEND_DIST_DIR=dist_dir):
                for route in ("/", "/privacy", "/admin", "/admin/login"):
                    resp = self.client.get(route)
                    self.assertEqual(resp.status_code, 200, msg=f"Failed on route {route}")
                    content = b"".join(resp.streaming_content) if resp.streaming else resp.content
                    self.assertIn(b"GUESTRA", content)

                asset_resp = self.client.get("/assets/app.js")
                self.assertEqual(asset_resp.status_code, 200)
                asset_body = (
                    b"".join(asset_resp.streaming_content)
                    if asset_resp.streaming
                    else asset_resp.content
                )
                self.assertIn(b"guestra", asset_body)

                missing_api = self.client.get("/api/nonexistent-endpoint/")
                self.assertEqual(missing_api.status_code, 404)

                missing_media = self.client.get("/media/private.jpg")
                self.assertEqual(missing_media.status_code, 404)

                traversal = self.client.get("/assets/../index.html")
                self.assertIn(traversal.status_code, (400, 404))
