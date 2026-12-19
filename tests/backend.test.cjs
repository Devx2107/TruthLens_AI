const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync('supabase/functions/analyze/index.ts', 'utf8')
  .replace(/^import "jsr:[^\n]+\n/, '');
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None }
}).outputText;

function server(fetchMock, secrets = {}, resolveDns = async (_host, type) => type === 'A' ? ['93.184.216.34'] : []) {
  let handler;
  const context = {
    Deno: { env: { get: key => secrets[key] }, serve: fn => { handler = fn; }, resolveDns },
    fetch: fetchMock, crypto: globalThis.crypto, Request, Response, URL,
    TextEncoder, TextDecoder, AbortController, AbortSignal, setTimeout, clearTimeout,
    console: { warn() {}, error() {} }
  };
  vm.runInNewContext(compiled, context);
  return payload => handler(new Request('https://project.supabase.co/functions/v1/analyze', {
    method: 'POST', headers: { 'x-real-ip': '203.0.113.4' }, body: JSON.stringify(payload)
  }));
}

const secrets = { SUPABASE_URL: 'https://project.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'private-test-key' };
const okJson = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });

const researchSecrets = { ...secrets, GROQ_API_KEY: 'test-key', TAVILY_API_KEY: 'test-search-key' };
const prompt = { action: 'research', input: 'The event took place in 2024.' };
const answer = 'The report dates the event to 2023.';
const quote = 'It took place in Zürich in 2023.';
const report = { title: 'Original report', url: 'https://source.example/article', content: 'Event report. ' + quote };
const citation = { id: 1, stance: 'contradicts', quote };
const groqResponse = value => okJson({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(value) } }] });

function scoreFixture(score, verdict, overall = 50, risk = 'Medium') {
  return { credibilityScore: overall, confidence: 80, riskLevel: risk, manipulationTechniques: [],
    claims: [{ claim: 'Jupiter is the largest planet.', score, verdict, confidence: 90, rationale: 'Model rationale.' }],
    summary: 'Summary', explanation: 'Explanation', warnings: [] };
}

function scoreServer(responses, requests) {
  return server(async (url, options) => {
    if (String(url).includes('check_analysis_rate_limit')) return okJson({ allowed: true });
    if (String(url).includes('analysis_cache')) {
      if (options?.method === 'POST') requests.push('cache write');
      return okJson([]);
    }
    if (String(url).includes('api.groq.com')) {
      requests.push(JSON.parse(options.body));
      return groqResponse(responses[Math.min(requests.filter(x => typeof x === 'object').length - 1, responses.length - 1)]);
    }
    throw new Error('Unexpected call');
  }, { ...secrets, GROQ_API_KEY: 'test' });
}

test('conflicting scores are retried with the explicit scale and consistent answer is preserved', async () => {
  const requests = [];
  const handle = scoreServer([scoreFixture(9, 'Likely true', 9, 'Low'), scoreFixture(90, 'Likely true', 90, 'Low')], requests);
  const result = await (await handle({ input: 'Jupiter is the largest planet.' })).json();
  assert.equal(result.claims[0].score, 90);
  assert.equal(result.claims[0].verdict, 'Likely true');
  assert.equal(result.riskLevel, 'Low');
  assert.equal(requests.filter(x => typeof x === 'object').length, 2);
  assert.match(JSON.stringify(requests[0]), /0-100 scale/);
  assert.ok(requests.includes('cache write'));
});

test('persistent contradictions become explicitly uncertain and are never cached', async () => {
  const requests = [];
  const handle = scoreServer([scoreFixture(9, 'Likely true', 9, 'Low')], requests);
  const result = await (await handle({ input: 'Jupiter is the largest planet.' })).json();
  assert.equal(result.credibilityScore, 50);
  assert.equal(result.confidence, 0);
  assert.equal(result.riskLevel, 'Medium');
  assert.equal(result.claims[0].score, 50);
  assert.equal(result.claims[0].confidence, 0);
  assert.equal(result.claims[0].verdict, 'Mixed');
  assert.match(result.claims[0].rationale, /conflicting/);
  assert.match(result.warnings.join(' '), /conflicting/);
  assert.equal(requests.includes('cache write'), false);
});

test('score boundaries preserve consistent verdicts without a second model call', async () => {
  for (const [score, verdict] of [[0, 'Likely false'], [44, 'Likely false'], [45, 'Mixed'], [69, 'Mixed'], [70, 'Likely true'], [100, 'Likely true']]) {
    const requests = [];
    const result = await (await scoreServer([scoreFixture(score, verdict)], requests)({ input: 'Boundary claim' })).json();
    assert.equal(result.claims[0].score, score);
    assert.equal(result.claims[0].verdict, verdict);
    assert.equal(requests.filter(x => typeof x === 'object').length, 1);
  }
});

function researchServer(calls, results, citations, config = researchSecrets) {
  return server(async (url, options) => {
    calls.push([String(url), options]);
    if (String(url).includes('check_analysis_rate_limit')) return okJson({ allowed: true });
    if (String(url) === 'https://api.tavily.com/search') return okJson({ results });
    if (String(url) === 'https://api.groq.com/openai/v1/chat/completions') {
      return groqResponse({ explanation: answer, citations });
    }
    throw new Error('Unexpected network call');
  }, config);
}

test('one basic search and one Groq call use server-side keys and verifiable excerpts', async () => {
  const calls = [];
  const handle = researchServer(calls, [report], [citation]);
  const response = await handle(prompt);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.deepEqual(await response.json(), { provider: 'Tavily', verdict: 'Contradicted', answer,
    sources: [{ title: report.title, url: report.url, quote, stance: 'contradicts' }] });
  assert.equal(calls.length, 3);
  const search = JSON.parse(calls[1][1].body);
  assert.equal(search.search_depth, 'basic');
  assert.equal(search.auto_parameters, false);
  assert.equal(search.query, prompt.input);
  assert.equal(calls[1][1].headers.Authorization, 'Bearer test-search-key');
  assert.equal(calls[2][1].headers.Authorization, 'Bearer test-key');
  assert.equal(calls[2][1].cache, 'no-store');
  const request = JSON.parse(calls[2][1].body);
  assert.equal(request.response_format.json_schema.strict, true);
  assert.equal(request.model, 'openai/gpt-oss-20b');
  assert.equal(request.tools, undefined);
});

test('mixed verdict requires both positions with real quotes', async () => {
  const other = { title: 'Other', url: 'https://other.example/article', content: 'The event was held in Zürich in 2024.' };
  const handle = researchServer([], [report, other], [citation, { id: 2, stance: 'supports', quote: other.content }]);
  assert.equal((await (await handle(prompt)).json()).verdict, 'Mixed evidence');
});

test('missing or fabricated attribution, unsafe links and duplicate IDs never yield a verdict', async () => {
  for (const citations of [[], [{ ...citation, id: 2 }], [citation, citation],
    [{ ...citation, quote: 'Invented text about the event.' }], [{ ...citation, stance: 'true' }]]) {
    const result = await (await researchServer([], [report], citations)(prompt)).json();
    assert.equal(result.insufficient, true);
    assert.equal(result.answer, undefined);
    assert.equal(result.verdict, undefined);
  }
  for (const url of ['javascript:alert(1)', 'https://user@source.example/', 'https://127.0.0.1/']) {
    const calls = [];
    const result = await (await researchServer(calls, [{ ...report, url }], [citation])(prompt)).json();
    assert.equal(result.insufficient, true);
    assert.deepEqual(result.sources, []);
    assert.equal(calls.length, 2);
  }
});

test('without provider keys only Wikipedia is contacted, even with old paid service settings', async () => {
  const calls = [];
  const handle = server(async url => {
    calls.push(String(url));
    if (String(url).includes('check_analysis_rate_limit')) return okJson({ allowed: true });
    return okJson({ pages: [{ key: 'Event_(2023)', title: 'Event', excerpt: '<span>Event</span> report. ' + quote }] });
  }, { ...secrets, GEMINI_API_KEY: 'legacy', GOOGLE_SEARCH_GROUNDING: 'true' });
  const result = await (await handle(prompt)).json();
  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[1]).host, 'en.wikipedia.org');
  assert.equal(result.insufficient, true);
  assert.equal(result.sources[0].url, 'https://en.wikipedia.org/wiki/Event_(2023)');
  assert.equal(result.answer, undefined);
});

test('free quota exhaustion stops without paid fallback', async () => {
  for (const stage of ['search', 'model']) {
    const calls = [];
    const handle = server(async url => {
      calls.push(String(url));
      if (String(url).includes('check_analysis_rate_limit')) return okJson({ allowed: true });
      if (stage === 'model' && String(url).includes('tavily')) return okJson({ results: [report] });
      return new Response('quota', { status: 429 });
    }, researchSecrets);
    const response = await handle(prompt);
    assert.equal(calls.length, stage === 'search' ? 2 : 3);
    if (stage === 'search') assert.equal(response.status, 503);
    else {
      const result = await response.json();
      assert.equal(result.insufficient, true);
      assert.equal(result.sources[0].url, report.url);
    }
  }
});

test('research is single-claim, bounded and rate limited', async () => {
  let calls = 0;
  const handle = server(async () => { calls++; return okJson({ allowed: false }); }, researchSecrets);
  assert.equal((await handle({ ...prompt, input: 'a'.repeat(501) })).status, 400);
  assert.equal((await handle({ ...prompt, items: [] })).status, 400);
  assert.equal(calls, 0);
  assert.equal((await handle(prompt)).status, 429);
  assert.equal(calls, 1);
});

test('research failures never echo provider content or substitute a model score', async () => {
  const handle = server(async url => String(url).includes('check_analysis_rate_limit')
    ? okJson({ allowed: true }) : new Response('sensitive', { status: 403 }), researchSecrets);
  const response = await handle(prompt);
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /sensitive|credibilityScore|answer/);
});

test('publication rejects accidentally merged live results', async () => {
  let writes = 0;
  const handle = server(async url => {
    if (String(url).includes('scan_pages')) writes++;
    return okJson({ allowed: true });
  }, researchSecrets);
  const scan = { id: 'private', input: 'A claim', inputType: 'text', credibilityScore: 50,
    riskLevel: 'Medium', engine: 'groq', claims: [], warnings: [], summary: 'Summary',
    explanation: 'Explanation', createdAt: new Date().toISOString(), answer, sources: [report] };
  assert.equal((await handle({ action: 'publish', scan })).status, 400);
  assert.equal(writes, 0);
});

test('a model cache hit refreshes reviews and never reuses Google review data', async () => {
  const generated = { credibilityScore: 50, confidence: 50, riskLevel: 'Medium', manipulationTechniques: [],
    claims: [{ claim: prompt.input, score: 50, confidence: 50, verdict: 'Mixed', rationale: 'Unverified' }],
    summary: 'Summary', explanation: 'Explanation', warnings: [] };
  let cached;
  let reviews = 0;
  let modelCalls = 0;
  const handle = server(async (url, options) => {
    if (String(url).includes('check_analysis_rate_limit')) return okJson({ allowed: true });
    if (String(url).includes('analysis_cache')) {
      if (options?.method === 'POST') cached = JSON.parse(options.body).payload;
      return okJson(cached ? [{ payload: cached }] : []);
    }
    if (String(url).includes('claims:search')) {
      reviews++;
      return okJson({ claims: [{ text: prompt.input, claimReview: [
        { textualRating: 'Rating ' + reviews, url: 'https://review.example/page' }
      ] }] });
    }
    modelCalls++;
    return groqResponse(generated);
  }, { ...researchSecrets, FACT_CHECK_API_KEY: 'test' });
  const first = await (await handle({ input: prompt.input })).json();
  assert.equal(first.evidence.factChecks[0].rating, 'Rating 1');
  assert.equal(first.researchAvailable, true);
  assert.equal(cached.evidence, undefined);
  const second = await (await handle({ input: prompt.input })).json();
  assert.equal(second.evidence.factChecks[0].rating, 'Rating 2');
  assert.equal(second.fromCache, true);
  assert.equal(modelCalls, 1);
});

test('cache hits receive fresh private scan identities without refetching', async () => {
  const cached = { id: 'old', input: 'A claim', inputType: 'text', sourceUrl: null,
    sourceTitle: null, sourceDescription: null, sourceExcerpt: 'A claim', credibilityScore: 60,
    confidence: 60, riskLevel: 'Medium', manipulationTechniques: [], claims: [],
    summary: 'Cached', explanation: 'Cached', warnings: [], engine: 'groq',
    createdAt: '2020-01-01T00:00:00Z', fromCache: false };
  const calls = [];
  const handle = server(async url => {
    calls.push(String(url));
    if (String(url).includes('check_analysis_rate_limit')) return okJson({ allowed: true });
    if (String(url).includes('analysis_cache')) return okJson([{ payload: cached }]);
    throw new Error('Unexpected network call');
  }, secrets);
  const first = await (await handle({ input: 'A claim', inputType: 'text' })).json();
  const second = await (await handle({ input: 'A claim', inputType: 'text' })).json();
  assert.notEqual(first.id, cached.id);
  assert.notEqual(second.id, first.id);
  assert.equal(first.fromCache, true);
  assert.equal(calls.length, 4);
});

test('publication reports database failure and cannot claim success', async () => {
  const handle = server(async url => {
    if (String(url).includes('check_analysis_rate_limit')) return okJson({ allowed: true });
    return new Response('storage unavailable', { status: 503 });
  }, secrets);
  const response = await handle({ action: 'publish', scan: {
    id: 'private', input: 'A claim', inputType: 'text', credibilityScore: 50,
    riskLevel: 'Medium', engine: 'groq', claims: [], warnings: [], summary: 'Summary',
    explanation: 'Explanation', createdAt: new Date().toISOString()
  } });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).ok, undefined);
});

test('publication inserts with a fresh public ID', async () => {
  const inserted = [];
  const handle = server(async (url, options) => {
    if (String(url).includes('check_analysis_rate_limit')) return okJson({ allowed: true });
    if (String(url).includes('scan_pages')) {
      inserted.push({ row: JSON.parse(options.body), prefer: options.headers.Prefer });
      return new Response(null, { status: 201 });
    }
    throw new Error('Unexpected network call');
  }, secrets);
  const scan = { id: 'private', input: 'A claim', inputType: 'text', credibilityScore: 50,
    riskLevel: 'Medium', engine: 'groq', claims: [], warnings: [], summary: 'Summary',
    explanation: 'Explanation', createdAt: new Date().toISOString() };
  const first = await (await handle({ action: 'publish', scan })).json();
  const second = await (await handle({ action: 'publish', scan })).json();
  assert.equal(first.ok, true);
  assert.notEqual(first.scanId, scan.id);
  assert.notEqual(first.scanId, second.scanId);
  assert.equal(inserted[0].row.scan_id, first.scanId);
  assert.equal(inserted[0].prefer, 'return=minimal');
});

test('batch returns successes alongside indexed invalid URL failures', async () => {
  const handle = server(async url => {
    if (String(url).includes('check_analysis_rate_limit')) return okJson({ allowed: true });
    if (String(url).includes('analysis_cache')) return okJson([]);
    throw new Error('Unexpected network call');
  }, secrets);
  const response = await handle({ mode: 'batch', items: [
    { input: 'A claim', inputType: 'text' },
    { input: 'http://127.0.0.1/private', inputType: 'url' }
  ] });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.results.length, 1);
  assert.equal(body.errors[0].index, 1);
  assert.equal(body.results[0].engine, 'heuristic');
  assert.ok(body.results[0].warnings[0].includes('heuristic'));
});

test('rate limit rejects before cache or model work', async () => {
  const calls = [];
  const handle = server(async url => {
    calls.push(String(url));
    return okJson({ allowed: false, reset_at: new Date(Date.now() + 60000).toISOString() });
  }, secrets);
  const response = await handle({ input: 'A claim', inputType: 'text' });
  assert.equal(response.status, 429);
  assert.equal(calls.length, 1);
  assert.ok((await response.json()).retryAfterSeconds > 0);
});

test('URL scan rejects hostnames resolving to private addresses', async () => {
  const calls = [];
  const handle = server(async url => {
    calls.push(String(url));
    if (String(url).includes('check_analysis_rate_limit')) return okJson({ allowed: true });
    if (String(url).includes('analysis_cache')) return okJson([]);
    throw new Error('Private page must not be fetched');
  }, secrets, async (_host, type) => type === 'A' ? ['127.0.0.1'] : []);
  const response = await handle({ input: 'https://example.com/story', inputType: 'url' });
  assert.equal(response.status, 400);
  assert.equal(calls.length, 2);
});

test('invalid model output becomes a labeled fallback and is not cached', async () => {
  const calls = [];
  const handle = server(async url => {
    calls.push(String(url));
    if (String(url).includes('check_analysis_rate_limit')) return okJson({ allowed: true });
    if (String(url).includes('analysis_cache')) return okJson([]);
    if (String(url).includes('api.groq.com')) {
      return groqResponse({ summary: 'incomplete' });
    }
    throw new Error('Unexpected network call');
  }, { ...secrets, GROQ_API_KEY: 'test-model-key' });
  const response = await handle({ input: 'A claim', inputType: 'text' });
  const result = await response.json();
  assert.equal(result.engine, 'heuristic');
  assert.ok(result.warnings[0].includes('heuristic'));
  assert.equal(calls.filter(url => url.includes('analysis_cache')).length, 1);
});

test('returns related fact checks with source links', async () => {
  const generated = { credibilityScore: 50, confidence: 50, riskLevel: 'Medium', manipulationTechniques: [], claims: [{ claim: 'A claim', score: 50, confidence: 50, verdict: 'Mixed', rationale: 'Needs context' }], summary: 'Summary', explanation: 'Explanation', warnings: [] };
  const calls = [];
  const handle = server(async (url, options) => {
    calls.push(String(url));
    if (String(url).includes('check_analysis_rate_limit')) return okJson({ allowed: true });
    if (String(url).includes('analysis_cache')) return options?.method === 'POST' ? okJson({}) : okJson([]);
    if (String(url).includes('api.groq.com')) return groqResponse(generated);
    if (String(url).includes('claims:search')) return okJson({ claims: [{ text: 'Similar claim', claimReview: [{ url: 'https://fact.example/check', publisher: { name: 'Fact Checker' }, textualRating: 'False', reviewDate: '2026-01-01' }] }] });
    throw new Error('Unexpected request');
  }, { ...secrets, GROQ_API_KEY: 'test-key', FACT_CHECK_API_KEY: 'fact-key' });
  const response = await handle({ input: 'A claim', inputType: 'text' });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.evidence.status, 'unavailable');
  assert.equal(result.evidence.factChecks[0].url, 'https://fact.example/check');
  assert.equal(result.evidence.factChecks[0].rating, 'False');
  assert.ok(result.warnings.some(w => w.includes('not evidence-backed')));
  assert.ok(calls.some(url => url.includes('claims:search')));
});

test('reports evidence failures without caching incomplete evidence', async () => {
  const generated = { credibilityScore: 50, confidence: 50, riskLevel: 'Medium', manipulationTechniques: [], claims: [], summary: 'Summary', explanation: 'Explanation', warnings: [] };
  let writes = 0;
  const handle = server(async (url, options) => {
    if (String(url).includes('check_analysis_rate_limit')) return okJson({ allowed: true });
    if (String(url).includes('analysis_cache')) { if (options?.method === 'POST') writes++; return okJson([]); }
    if (String(url).includes('api.groq.com')) return groqResponse(generated);
    return new Response('', { status: 503 });
  }, { ...secrets, GROQ_API_KEY: 'key', FACT_CHECK_API_KEY: 'key' });
  const result = await (await handle({ input: 'A claim', inputType: 'text' })).json();
  assert.equal(result.evidence.status, 'unavailable');
  assert.equal(result.evidence.factCheckStatus, 'unavailable');
  assert.equal(writes, 0);
});

test('links publisher ratings only to exactly matching claims', async () => {
  const generated = { credibilityScore: 50, confidence: 50, riskLevel: 'Medium', manipulationTechniques: [], claims: [
    { claim: 'Vaccines contain microchips', score: 50, confidence: 50, verdict: 'Mixed', rationale: 'Needs evidence' },
    { claim: 'Vaccines do not contain microchips', score: 50, confidence: 50, verdict: 'Mixed', rationale: 'Needs evidence' },
    { claim: 'Third claim', score: 50, confidence: 50, verdict: 'Mixed', rationale: 'Needs evidence' },
    { claim: 'Fourth claim', score: 50, confidence: 50, verdict: 'Mixed', rationale: 'Needs evidence' },
  ], summary: 'Summary', explanation: 'Explanation', warnings: [] };
  const handle = server(async (url, options) => {
    if (String(url).includes('check_analysis_rate_limit')) return okJson({ allowed: true });
    if (String(url).includes('analysis_cache')) return options?.method === 'POST' ? okJson({}) : okJson([]);
    if (String(url).includes('api.groq.com')) return groqResponse(generated);
    if (String(url).includes('claims:search')) {
      const query = new URL(url).searchParams.get('query');
      if (query === 'Third claim') return new Response('', { status: 503 });
      return okJson({ claims: [{ text: 'Vaccines contain microchips', claimReview: [
        { url: 'https://example.com/a', publisher: { name: 'Reviewer A' }, textualRating: 'False' },
        { url: 'https://example.org/b', publisher: { name: 'Reviewer B' }, textualRating: 'Misleading' },
        { url: 'javascript:alert(1)', publisher: { name: 'Bad' }, textualRating: 'True' },
      ] }] });
    }
    throw new Error('Unexpected request');
  }, { ...secrets, GROQ_API_KEY: 'key', FACT_CHECK_API_KEY: 'key' });
  const result = await (await handle({ input: 'Vaccines contain microchips', inputType: 'text' })).json();
  assert.equal(result.evidence.claimAssessments[0].status, 'reviewed');
  assert.equal(result.evidence.claimAssessments[0].reviews.length, 2);
  assert.equal(result.evidence.claimAssessments[0].reviews[0].rating, 'False');
  assert.equal(result.evidence.claimAssessments[1].status, 'no_match');
  assert.equal(result.evidence.claimAssessments[2].status, 'unavailable');
  assert.equal(result.evidence.claimAssessments[3].status, 'not_searched');
  assert.equal(result.evidence.factCheckStatus, 'unavailable');
});
