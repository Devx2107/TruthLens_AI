# TruthLens AI

A Chrome extension for AI-assisted assessment of pasted or selected text. Gemini does not browse or verify sources in this application; its answer can be wrong. The user must consent before sending text to the service and Google.

## Local setup

Requires Node.js 22 or later. Run `npm install`, then `npm run generate-token`. Give the generated access token to the extension user, and keep the generated hash for server configuration. Each user should receive a different token; remove its hash and restart the server to revoke it. Do not put tokens or the Gemini key in source control or the extension bundle.

In PowerShell, set `$env:GEMINI_API_KEY="your-key"` and `$env:ACCESS_TOKEN_HASHES="generated-sha256-hash"`; then run `npm run server`. The server binds to 127.0.0.1:5000 by default. Multiple token hashes can be comma-separated. Optionally set `GEMINI_MODEL` (default `gemini-2.5-flash`).

Run `npm run build` in another terminal. Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `dist`. Open the extension, enter the token under Access settings, paste or select text, agree to the disclosure, and click Analyze. Chrome restricts access to internal pages and the Chrome Web Store; paste text there instead. The token is stored in Chrome local extension storage; clear it in settings to remove it.

## Deployment and distribution

### Render quick start

1. Put this project in a Git repository accessible to your Render account. In Render, create a Blueprint from that repository and select the included `render.yaml`. Review the selected compute plan and its cost before creating the service.
2. Before deploying, load `dist` as an unpacked extension in Chrome and copy its ID from `chrome://extensions`. For the eventual store build, use the Chrome Web Store item ID instead; if the ID changes, update `EXTENSION_ID` on Render.
3. Run `npm run generate-token` locally. Store the access token securely for the extension and provide its SHA-256 hash as `ACCESS_TOKEN_HASHES` in Render. Add the new Gemini key as `GEMINI_API_KEY` and the extension ID as `EXTENSION_ID` in Render's environment settings. Do not commit these values or send the Gemini key in chat.
4. Deploy and check the service's `/health` endpoint. Set `VITE_API_URL` to the resulting `https://...onrender.com` origin, rebuild the extension, reload it in Chrome, and run a real claim through it. Recheck the extension ID after loading the rebuilt package.
5. Before making the service public, configure appropriate edge rate limiting and spending controls; complete and publish the privacy policy, then supply its URL and accurate data disclosures in the Chrome Web Store dashboard.

The Render service terminates HTTPS at its edge and forwards requests to the application. The free plan can have cold starts; check Render's current plan details and pricing before choosing it. No deployment or account connection is performed by the Blueprint until you create it in Render.

The included Dockerfile packages the API. Deploy behind a managed HTTPS reverse proxy; do not expose the plain HTTP port directly to the internet. Set `HOST=0.0.0.0`, `PORT` as required, `GEMINI_API_KEY`, `ACCESS_TOKEN_HASHES`, and `EXTENSION_ID` (the 32-letter Chrome extension ID) as secrets/configuration in the hosting platform. The process refuses non-loopback startup without the extension ID. Allow only the proxy to reach the container. `GET /health` is available for health checks. The API authenticates each request with a bearer token and uses in-memory per-token and connection-IP rate limits. These limits reset on restart and are per process; do not scale to multiple instances without a shared rate limiter and edge-level DDoS protection. Behind a proxy, connection-IP limiting aggregates traffic at that proxy; configure a trusted edge rate limiter instead of trusting arbitrary forwarding headers. Set provider spending limits and monitor usage. Provision, deliver, rotate and revoke unique tokens through a secure operator-controlled process; this project does not implement self-service accounts.

Build the extension with `VITE_API_URL` set to the deployed **HTTPS origin** (for example `$env:VITE_API_URL="https://api.example.com"; npm run build`). The build generates a host permission for that origin. The extension ID must remain stable between builds; use your Chrome Web Store item ID or a stable development key. Never include secrets in `VITE_` variables. Verify the built manifest and test against the deployed service before zipping the contents of `dist` for review.

Before a public launch: revoke the Gemini key that was previously committed, deploy and secure the service, test real Chrome and Gemini requests, complete and publish [PRIVACY.md](PRIVACY.md), and provide accurate privacy and data-use disclosures in the Chrome Web Store dashboard. The operator must reflect actual hosting logs and Google's applicable terms in the policy. No service, token distribution, policy publication, or store listing is created automatically by this repository.

Run `npm run lint`, `npm test`, and `npm run build` before release.
