import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile


SOURCE_ROOT = Path(__file__).resolve().parents[1]


class ExtensionBuildTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / "scripts").mkdir()
        shutil.copy2(SOURCE_ROOT / "scripts" / "build_extension.py", self.root / "scripts")
        shutil.copytree(SOURCE_ROOT / "truthlens-extension", self.root / "truthlens-extension")

    def tearDown(self):
        self.temp.cleanup()

    def run_build(self, **settings):
        env = os.environ.copy()
        for name in ("VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY", "TRUTHLENS_WEB_APP_URL", "TRUTHLENS_ALLOW_LOCAL_WEB"):
            env.pop(name, None)
        env.update(settings)
        return subprocess.run([sys.executable, str(self.root / "scripts" / "build_extension.py")],
                              env=env, capture_output=True, text=True)

    def test_requires_release_configuration(self):
        result = self.run_build()
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse((self.root / "dist" / "truthlens-extension.zip").exists())

    def test_packages_popup_and_only_public_settings(self):
        result = self.run_build(VITE_SUPABASE_URL="https://project.supabase.co",
                                VITE_SUPABASE_ANON_KEY="public-test-key",
                                TRUTHLENS_WEB_APP_URL="https://truthlens.example")
        self.assertEqual(result.returncode, 0, result.stderr)
        with zipfile.ZipFile(self.root / "dist" / "truthlens-extension.zip") as archive:
            names = set(archive.namelist())
            self.assertIn("popup.html", names)
            self.assertIn("background.js", names)
            self.assertIn("research.js", names)
            self.assertIn('src="research.js"', archive.read("popup.html").decode())
            self.assertIn('["research.js", "content.js"]', archive.read("background.js").decode())
            for secret in ("GEMINI_API_KEY", "GROQ_API_KEY", "TAVILY_API_KEY"):
                self.assertNotIn(secret, archive.read("research.js").decode())
            self.assertNotIn("options.html", names)
            manifest = json.loads(archive.read("manifest.json"))
            config = archive.read("config.js").decode()
            self.assertEqual(manifest["action"]["default_popup"], "popup.html")
            self.assertEqual(manifest["host_permissions"], ["https://project.supabase.co/*"])
            self.assertIn("https://truthlens.example", config)
            self.assertNotIn("__SUPABASE", config)
            self.assertNotIn("SERVICE_ROLE", config)

    def test_rejects_secret_key_and_url_credentials(self):
        settings = dict(VITE_SUPABASE_URL="https://project.supabase.co",
                        VITE_SUPABASE_ANON_KEY="sb_secret_do_not_ship",
                        TRUTHLENS_WEB_APP_URL="https://truthlens.example")
        self.assertNotEqual(self.run_build(**settings).returncode, 0)
        for secret in ("gsk_example", "tvly-example", "AIzaExample"):
            settings["VITE_SUPABASE_ANON_KEY"] = secret
            self.assertNotEqual(self.run_build(**settings).returncode, 0)
        settings["VITE_SUPABASE_ANON_KEY"] = "public-test-key"
        settings["VITE_SUPABASE_URL"] = "https://user:pass@project.supabase.co"
        self.assertNotEqual(self.run_build(**settings).returncode, 0)

    def test_local_web_requires_explicit_development_flag(self):
        settings = dict(VITE_SUPABASE_URL="https://project.supabase.co",
                        VITE_SUPABASE_ANON_KEY="public-test-key",
                        TRUTHLENS_WEB_APP_URL="http://127.0.0.1:5173")
        self.assertNotEqual(self.run_build(**settings).returncode, 0)
        settings["TRUTHLENS_ALLOW_LOCAL_WEB"] = "1"
        self.assertEqual(self.run_build(**settings).returncode, 0)
        settings["TRUTHLENS_WEB_APP_URL"] = "http://example.com"
        self.assertNotEqual(self.run_build(**settings).returncode, 0)


if __name__ == "__main__":
    unittest.main()
