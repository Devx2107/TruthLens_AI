"""Create a configured, installable Chromium extension ZIP."""
import json
import base64
import os
from pathlib import Path
import shutil
import sys
import zipfile
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "truthlens-extension"
TARGET = ROOT / "dist" / "truthlens-extension"
ZIP = ROOT / "dist" / "truthlens-extension.zip"


def main() -> None:
    url = os.environ.get("VITE_SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("VITE_SUPABASE_ANON_KEY", "")
    site = os.environ.get("TRUTHLENS_WEB_APP_URL", "").rstrip("/")
    project = urlparse(url)
    website = urlparse(site)
    local_website = (os.environ.get("TRUTHLENS_ALLOW_LOCAL_WEB") == "1"
                     and website.scheme == "http" and website.hostname in ("localhost", "127.0.0.1"))
    if not (project.scheme == "https" and project.hostname and project.hostname.endswith(".supabase.co")
            and not project.username and not project.password and project.port in (None, 443)
            and project.path in ("", "/") and not project.query and not project.fragment
            and (website.scheme == "https" or local_website) and website.hostname and not website.username
            and not website.password and not website.query and not website.fragment and key):
        sys.exit("Set VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY and TRUTHLENS_WEB_APP_URL to production values.")
    if "service_role" in key.lower() or "gemini" in key.lower() or key.startswith(("sb_secret_", "gsk_", "tvly-", "AIza", "xai-")):
        sys.exit("Only the public Supabase anon key may be packaged.")
    if key.startswith("eyJ"):
        try:
            claims = json.loads(base64.urlsafe_b64decode(key.split(".")[1] + "=="))
        except (IndexError, ValueError):
            sys.exit("Supabase anon key is malformed.")
        if claims.get("role") != "anon":
            sys.exit("Only the public Supabase anon key may be packaged.")
    if TARGET.exists():
        shutil.rmtree(TARGET)
    shutil.copytree(SOURCE, TARGET, ignore=shutil.ignore_patterns("README.md", "options.*", "content.css"))
    manifest_path = TARGET / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest["host_permissions"] = [f"https://{project.hostname}/*"]
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    config = TARGET / "config.js"
    config.write_text(
        "globalThis.TRUTHLENS_CONFIG = " + json.dumps({
            "supabaseUrl": url,
            "supabaseAnonKey": key,
            "webAppUrl": site,
        }) + ";\n", encoding="utf-8")
    with zipfile.ZipFile(ZIP, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for path in TARGET.rglob("*"):
            if path.is_file():
                archive.write(path, path.relative_to(TARGET))
    print(f"Created {ZIP}")


if __name__ == "__main__":
    main()
