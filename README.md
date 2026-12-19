# TruthLens AI

TruthLens is a full-stack misinformation analysis app. Paste a message, headline, or URL—or scan several inputs in batch mode—to get a credibility score, risk level, manipulation signals, claim-by-claim reasoning, and a shareable result page.

The app is decision support, not an authority: scores are model-assisted estimates and should be checked against the source and independent reporting.

## What it does

- Analyzes text and URLs with Groq through a Supabase Edge Function.
- Fetches URL metadata and readable page excerpts before analysis.
- Adds a transparent domain reputation signal to URL results. This describes the publisher domain, not whether a specific article is true.
- Breaks longer inputs into individual claims with verdicts, confidence, rationale, and scores.
- Offers optional claim and news searches with the query shown before opening Google. Search results are starting points, not verified sources.
- Supports single scans and one-input-per-line batch scans.
- Saves scans locally, with optional Supabase Auth magic-link sign-in for synced history.
- Keeps scans private by default; `Share & copy link` explicitly publishes a `/scan/:id` page and copies its link.
- Uses a local heuristic fallback when Supabase or Groq is not configured.
- Applies a server-side rate limit of 20 requests per five-minute scope window and shows a retry countdown in the UI.

## Stack

- React 18, TypeScript, Vite, Tailwind CSS, Lucide React
- Supabase Edge Functions, Postgres, Row Level Security, Supabase Auth
- Groq structured outputs, English Wikipedia and optional Tavily web search

## Setup

```bash
npm install
```

Create a `.env` file with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Without these values, the app runs in local demo mode.

Then:

1. Apply `supabase/migrations/202606290001_truthlens.sql`.
2. Deploy `supabase/functions/analyze/index.ts` as the `analyse` Edge Function. The existing project's endpoint slug is `analyse` even if its display name is `analyze`.
3. For AI analysis, use a [Groq Free plan](https://console.groq.com/docs/rate-limits) account and set `GROQ_API_KEY` in Edge Function secrets. Get a key from [Groq Console](https://console.groq.com/keys). Groq hosts the GPT-OSS 20B model. There is no dependency on xAI, Gemini or Google Search grounding. Old Gemini and grounding settings are ignored.
4. Keep your accounts on their free plans without payment methods or paid overages. The app cannot determine the plan behind a key. A paid key may incur charges. Keep all provider keys server-side, out of Vite, Git and the extension package.

### Live research for unmatched claims

| Server settings | Scan and research |
| --- | --- |
| No model or search keys | Wording estimate and English Wikipedia reference links. No AI verdict. |
| `GROQ_API_KEY` | Groq scan and analysis of [Wikipedia search excerpts](https://www.mediawiki.org/wiki/API:REST_API/Reference#Search_pages). Best for general knowledge. |
| `GROQ_API_KEY` and `TAVILY_API_KEY` | Groq scan and analysis of broader web excerpts from [Tavily's free plan](https://docs.tavily.com/documentation/api-credits). Each source check uses one basic search. Leave pay-as-you-go off. |

Optional published reviews use `FACT_CHECK_API_KEY` for Google Fact Check Tools. Leave it unset to avoid Google API setup altogether. When configured, up to three claims are checked per scan. Exact wording matches show the original publisher's rating and link. Compare dates and context. Other matches are leads only.

Choose **Check sources** under a claim without a matching review. The live endpoint accepts `{ "action": "research", "input": "One public claim" }` with up to 500 characters. It submits one search to the configured provider, then one Groq request if excerpts and a key are available. Without a Tavily key it uses Wikipedia. It never retries a quota failure on a paid service. If the model is unavailable, retrieved links remain available for manual checking.

The server checks each cited quote against a returned excerpt and builds links from search results. It derives the assessment from cited positions. Invalid or missing citations leave the claim unverified. Excerpts may lack context and an exact quote cannot establish whether the interpretation is correct. Initial scores remain separate. Live answers and review data are excluded from saved scans and public shares.

After deploying the updated function and rebuilding both clients, check an unmatched public claim in the scanner, popup and selection overlay. Confirm linked sources and quotes appear for a supported assessment. Review [the privacy page](public/privacy.html), deploy it at `/privacy.html` and update [store disclosures](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) to match actual data use.

Run the app and checks with:

```bash
npm run dev
npm test
npm run extension:check
npm run typecheck
npm run lint
npm run build
```

The development server runs at `http://localhost:5173`. To run the optional isolated UI tests, install `playwright-core` locally with `npm install --no-save --package-lock=false playwright-core` and run `node --test tests/research.browser.cjs` with Chrome installed. These tests intercept browser traffic and use fixture responses.

## API

`POST /functions/v1/analyse`

Single input:

```json
{ "mode": "single", "input": "https://example.com/article", "inputType": "url" }
```

Batch input:

```json
{
  "mode": "batch",
  "items": [
    { "input": "A headline", "inputType": "text" },
    { "input": "https://example.com/article", "inputType": "url" }
  ]
}
```

Responses include `credibilityScore`, `confidence`, `riskLevel`, `claims`, `manipulationTechniques`, source metadata, and—when the input is a URL—`sourceCredibility`.

## Data and privacy

Local history stays in the browser. Signed-in history is stored per user in `analysis_history`. Scans are not written to public `scan_pages` during analysis; the explicit `Share & copy link` action publishes one result with `is_public = true`. Public share pages are readable only when `is_public = true`. The service role is used only for cache and explicit publication; client access is protected by RLS policies in the migrations.

## Project layout

```text
src/
  App.tsx                 Scanner, auth, history, batch mode, sharing
  components/             Result cards and credibility meter
  lib/analyze.ts          API client and local fallback
  lib/storage.ts          Browser persistence
  types.ts                Shared result/request types
supabase/
  functions/analyze/      URL fetching, reputation, Groq, caching, rate limit
  migrations/             Tables, rate-limit RPC, and RLS policies
```

## Release preparation

TruthLens is distributed primarily as a Chromium extension with a companion web app. The toolbar popup scans pasted text or the current page; selected text can be scanned from the right-click menu. The extension keeps its own local history. The backend can cache the input and initial model analysis separately.

Apply both migrations in order: `202606290001_truthlens.sql`, then `202608230001_privacy_defaults.sql`. The second migration makes old public scan pages private, so existing public links stop resolving until shared again. Deploy the updated `analyse` Edge Function with Supabase URL and service-role secrets and the optional free-tier keys described above.

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for the web build. The web build is written to `dist/web`, separately from the extension package.

### Host the web app on Render

The included `render.yaml` defines a Render static site and rewrites `/scan/*` to the app so shared links can load directly. After committing and pushing the file, create a Blueprint in Render from this repository and enter your existing TruthLens project's `VITE_SUPABASE_URL` and public `VITE_SUPABASE_ANON_KEY` when prompted. These values are embedded in the browser build: never enter the service-role key or provider keys as `VITE_` variables. Render's Node version is pinned to 22.16.0. Review the planned resources before applying.

In the existing TruthLens Supabase project, add the deployed Render URL to the Auth redirect URL allowlist and configure the site URL as appropriate for your existing deployments. Provider configuration stays in the Supabase Edge Function secrets. Hosting on Render does not itself deploy the Edge Function, run migrations, change existing Supabase projects, or publish the browser extension. Check the status and impact of the privacy migration above before applying it; existing links may be affected.

Vercel remains an alternative: `vercel.json` selects `dist/web` and rewrites direct `/scan/:id` visits to the app.

Set the same public Supabase values and `TRUTHLENS_WEB_APP_URL=https://your-site.example` when running `npm run extension:build`. The script produces `dist/truthlens-extension.zip` and an unpacked directory. Install the latter locally through Chrome or Edge's **Load unpacked** to smoke-test popup, current-page, right-click, and web navigation flows. The configured ZIP can then be submitted through your own store account.

Batch requests accept 1–10 items and return `results` plus indexed `errors`; one failed item does not discard other results. Each input is limited to 10,000 characters. Sharing is explicit; `publish` returns a fresh public `scanId` only after the record is saved.

## License

MIT
