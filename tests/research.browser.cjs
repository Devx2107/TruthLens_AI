// Optional integration test. Requires playwright-core and a local Chrome installation.
// All browser requests are intercepted. No API credentials or deployment required.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const test = require('node:test');

const claim = 'The event took place in 2024.';
const scan = { id: 'fixture', input: claim, inputType: 'text', credibilityScore: 65, confidence: 50,
  summary: 'Initial analysis', explanation: 'Estimate', manipulationTechniques: [], riskLevel: 'Medium',
  claims: [claim, 'Another claim'].map(claim => ({ claim, score: 65, confidence: 50, verdict: 'Mixed', rationale: 'Estimate' })),
  engine: 'groq', warnings: [], createdAt: new Date().toISOString(), researchAvailable: true,
  evidence: { status: 'available', factCheckStatus: 'available', factChecks: [], claimAssessments: [
    { claimIndex: 0, status: 'no_match', reviews: [] },
    { claimIndex: 1, status: 'reviewed', reviews: [{ publisher: 'Review fixture', rating: 'False', url: 'https://review.example' }] }
  ] } };
const live = { provider: 'Tavily', verdict: 'Contradicted', answer: 'The event was in 2023.',
  sources: [{ title: 'Original report', url: 'https://source.example/event', stance: 'contradicts', quote: 'The event took place in 2023.' }] };

test('web, popup and selection overlay display only complete live answers on user action', async t => {
  const { build } = await import('vite');
  const bundle = await build({ build: { write: false }, logLevel: 'error', define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://fixture.supabase.co'),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('fake-anon')
  } });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  t.after(() => browser.close());
  for (const surface of ['web', 'popup', 'overlay']) {
    await t.test(surface, async () => {
      const page = await browser.newPage();
      page.setDefaultTimeout(5000);
      const requests = [];
      const errors = [];
      page.on('pageerror', err => errors.push(err.message));
      await page.exposeFunction('mockBackend', payload => {
        requests.push(payload);
        if (payload.action === 'publish') return { ok: true, scanId: 'published' };
        if (payload.action !== 'research') return scan;
        const attempts = requests.filter(r => r.action === 'research').length;
        if (attempts === 2) return { ...live, sources: [{ ...live.sources[0], url: 'javascript:alert(1)' }] };
        if (attempts === 3) return { provider: 'Wikipedia', insufficient: true, sources: [] };
        if (attempts === 4) return { provider: 'Wikipedia', insufficient: true, modelUnavailable: true,
          sources: [{ title: 'Manual lead', url: 'https://en.wikipedia.org/wiki/Event' }] };
        return live;
      });
      await page.addInitScript(() => {
        // Playwright needs access to the selection overlay's closed shadow tree in this fixture.
        const attach = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function() { return attach.call(this, { mode: 'open' }); };
        window.chrome.runtime = {
          onMessage: { addListener(fn) { window.deliver = fn; } },
          async sendMessage({ input, type }) {
            if (type === 'TRUTHLENS_RESEARCH') return { data: await window.mockBackend({ action: 'research', input }) };
            return { result: await window.mockBackend({ input }) };
          }
        };
        window.chrome.storage = { local: { get: async () => ({}) }, onChanged: { addListener() {} } };
      });
      await page.route('**/*', async route => {
        const req = route.request();
        const { hostname, pathname } = new URL(req.url());
        if (hostname === 'fixture.supabase.co' && req.method() === 'POST') {
          const json = await page.evaluate(payload => window.mockBackend(payload), req.postDataJSON());
          return route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
        }
        if (hostname !== 'local.example') return route.abort();
        const file = pathname.slice(1) || 'index.html';
        if (surface === 'web') {
          const asset = bundle.output.find(entry => entry.fileName === file);
          if (!asset) return route.abort();
          return route.fulfill({ contentType: file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html',
            body: asset.code || asset.source });
        }
        if (surface === 'overlay' && file === 'index.html') return route.fulfill({ contentType: 'text/html',
          body: '<!doctype html><body><script src="research.js"></script><script src="content.js"></script></body>' });
        if (!['popup.html', 'config.js', 'popup.js', 'research.js', 'content.js', 'popup.css'].includes(file)) return route.abort();
        return route.fulfill({ path: 'truthlens-extension/' + file });
      });
      await page.goto('https://local.example/' + (surface === 'popup' ? 'popup.html' : ''));
      if (surface === 'overlay') {
        await page.evaluate(result => {
          window.deliver({ type: 'TRUTHLENS_LOADING', requestId: 'a' });
          window.deliver({ type: 'TRUTHLENS_RESULT', requestId: 'a', result });
        }, scan);
      } else {
        await page.locator('textarea').fill(claim);
        await page.locator(surface === 'web' ? 'button[type=submit]' : '#scan').click();
      }
      const button = page.getByRole('button', { name: 'Check sources', exact: true });
      await button.waitFor();
      assert.equal(await button.count(), 1);
      assert.equal(requests.filter(r => r.action === 'research').length, 0);
      await button.click();
      await page.getByText(live.verdict, { exact: true }).waitFor();
      assert.equal(await page.getByText('Original report', { exact: true }).getAttribute('href'), live.sources[0].url);
      assert.equal(await page.getByText(live.answer, { exact: true }).textContent(), live.answer);
      assert.deepEqual(requests.at(-1), { action: 'research', input: claim });
      if (surface === 'web') {
        await page.getByRole('button', { name: 'Share & copy link' }).click();
        await page.getByText(/Public link/).waitFor();
        assert.equal(requests.at(-1).action, 'publish');
        assert.doesNotMatch(JSON.stringify(requests.at(-1)), /Contradicted|source.example|Review fixture/);
        assert.doesNotMatch(await page.evaluate(() => JSON.stringify(localStorage)), /Contradicted|source.example|Review fixture/);
      }
      const retry = page.getByRole('button', { name: 'Check again', exact: true });
      await retry.click();
      await page.getByText(/could not be displayed/).waitFor();
      assert.equal(await page.getByText('Original report').count(), 0);
      await retry.click();
      await page.getByText(/Insufficient cited evidence/).waitFor();
      await retry.click();
      await page.getByText('Manual lead', { exact: true }).waitFor();
      assert.equal(await page.getByText(live.verdict, { exact: true }).count(), 0);
      await page.getByText(/AI analysis unavailable/).waitFor();
      assert.deepEqual(errors, []);
      await page.close();
    });
  }
});
