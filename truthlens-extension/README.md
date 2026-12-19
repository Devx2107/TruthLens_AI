# TruthLens browser extension

The toolbar popup scans pasted text, links, and the current HTTP(S) webpage. Press Ctrl+Enter (or Command+Enter) to scan the input. Select text on a page and use **Check with TruthLens AI** in the right-click menu for an in-page result. Reopen up to 20 recent scans or clear extension history from the popup. The popup links to the companion web app.

The popup can open optional Google and Google News searches for a claim. The query is displayed before opening a link and is sent to Google only when the link is opened; search results are not verified sources.

During analysis the shared backend sends up to three extracted claims to Google Fact Check Tools when configured. The popup and selection overlay attribute ratings and link to published reviews only when wording matches; users should check dates and context. Other results are related leads, and unmatched or unavailable claims remain unverified. Review ratings do not change the model score.

**Check sources** searches English Wikipedia by default. The backend uses Tavily instead when its free search key is configured. Groq can compare the retrieved excerpts to a claim and return a cited assessment. Missing or invalid citations leave the claim unverified. Live answers and reviews stay out of persistent history. See the [free setup](../README.md#live-research-for-unmatched-claims).

Production users install the configured ZIP created by `npm run extension:build`. The source folder contains configuration placeholders and cannot contact a backend directly. Recent extension results stay in `chrome.storage.local`; web account history is separate.

The build accepts `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `TRUTHLENS_WEB_APP_URL`. These are public release settings. Never package service-role, Groq, Tavily or Google API keys. The URL must use `https://<project>.supabase.co` to match the extension host permission.

For local testing, set those environment variables, run the build, then load `dist/truthlens-extension` through Chrome or Edge's **Load unpacked** option. Restricted browser pages cannot be scanned. The popup explains this when **Scan current page** is selected.

For a local companion site without a hosted URL, set `TRUTHLENS_WEB_APP_URL=http://127.0.0.1:5173` and `TRUTHLENS_ALLOW_LOCAL_WEB=1` before building the extension. Run the web app on that address while testing. This is a local test package. A store release should use the deployed HTTPS web app URL and omit the local flag.

The companion web app builds separately to `dist/web`, so either build may run without deleting the other. Both clients use the same Supabase Edge Function. Scanning transmits the selected text or URL to the service for processing; avoid submitting sensitive information. Before store submission, verify the deployed companion site's /privacy.html page is accurate and accessible and link it in the Chrome Web Store dashboard.
