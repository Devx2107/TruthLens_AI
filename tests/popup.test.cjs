const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function popup(initial = []) {
  const elements = new Map();
  const make = () => ({ children: [], hidden: false, disabled: false, value: '', textContent: '', listeners: {},
    addEventListener(name, fn) { this.listeners[name] = fn; },
    replaceChildren() { this.children = []; }, append(...nodes) { this.children.push(...nodes); },
    appendChild(node) { this.children.push(node); }, focus() {}, scrollIntoView() {},
    click() { return this.listeners.click?.(); } });
  const document = { getElementById(id) { if (!elements.has(id)) elements.set(id, make()); return elements.get(id); }, createElement: make };
  let scans = initial;
  let scanCalls = 0;
  const chrome = { storage: { local: { async get() { return { recentScans: scans }; }, async remove() { scans = []; } }, onChanged: { addListener() {} } },
    runtime: { async sendMessage() { scanCalls++; return { error: 'offline' }; } }, tabs: {} };
  vm.runInNewContext(fs.readFileSync('truthlens-extension/popup.js', 'utf8'), { document, chrome, globalThis: { TRUTHLENS_CONFIG: {} }, setInterval, clearInterval, Number, Array, String, URL });
  return { elements, get calls() { return scanCalls; }, get scans() { return scans; } };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test('the worker keeps live research and review data out of extension history', async () => {
  const writes = [];
  const calls = [];
  let listener;
  const chrome = { storage: { local: {
    get: async () => ({}), set: async payload => writes.push(payload)
  } }, runtime: {
    onInstalled: { addListener() {} },
    onMessage: { addListener(fn) { listener = fn; } }
  }, contextMenus: { onClicked: { addListener() {} } } };
  const config = { supabaseUrl: 'https://project.supabase.co', supabaseAnonKey: 'anon' };
  const fetch = async (url, options) => {
    calls.push({ url, ...options });
    if (JSON.parse(options.body).action === 'research') return Response.json({ answer: 'Live' });
    return Response.json({ id: 'example', credibilityScore: 50, warnings: [], claims: [], evidence: { status: 'available' } });
  };
  vm.runInNewContext(fs.readFileSync('truthlens-extension/background.js', 'utf8'), {
    importScripts() {}, TRUTHLENS_CONFIG: config, chrome, fetch, AbortSignal
  });
  const send = type => new Promise(resolve => listener({ type, input: 'Claim', inputType: 'text' }, {}, resolve));
  const scan = await send('TRUTHLENS_ANALYZE');
  assert.equal(scan.result.evidence.status, 'available');
  assert.equal(writes[0].recentScans[0].evidence, undefined);
  const result = await send('TRUTHLENS_RESEARCH');
  assert.equal(result.data.answer, 'Live');
  assert.equal(writes.length, 1);
  assert.equal(calls[1].cache, 'no-store');
  assert.deepEqual(JSON.parse(calls[1].body), { action: 'research', input: 'Claim' });
});

test('recent scans can be reopened and explicitly cleared', async () => {
  const scan = { id: 'one', input: '<b>claim</b>', credibilityScore: 70, riskLevel: 'Low', warnings: [], claims: [], summary: 'Example' };
  const view = popup([scan]);
  await tick();
  const list = view.elements.get('history-list');
  assert.equal(list.children.length, 1);
  const button = list.children[0].children[0];
  assert.equal(button.children[0].textContent, '<b>claim</b>');
  button.click();
  assert.equal(view.elements.get('input').value, scan.input);
  assert.equal(view.elements.get('result').hidden, false);
  view.elements.get('clear-history').click();
  assert.equal(view.elements.get('clear-confirm').hidden, false);
  await view.elements.get('confirm-clear').click();
  assert.equal(view.scans.length, 0);
  assert.equal(list.children.length, 0);
});

test('Ctrl+Enter scans input', async () => {
  const view = popup();
  await tick();
  const input = view.elements.get('input');
  input.value = 'A claim';
  let prevented = false;
  input.listeners.keydown({ key: 'Enter', ctrlKey: true, preventDefault() { prevented = true; } });
  await tick();
  assert.equal(prevented, true);
  assert.equal(view.calls, 1);
});

test('verification links show and safely encode the selected claim', async () => {
  const scan = { id: 'one', input: 'original', inputType: 'text', credibilityScore: 70, riskLevel: 'Low', warnings: [], claims: [{ claim: 'A & B?', score: 70, rationale: 'Check it' }], summary: 'Example' };
  const view = popup([scan]);
  await tick();
  view.elements.get('history-list').children[0].children[0].click();
  const section = view.elements.get('result').children.find(child => child.className === 'verification');
  assert.match(section.children[2].textContent, /A & B\?/);
  assert.equal(section.children[3].href, 'https://www.google.com/search?q=A%20%26%20B%3F');
  assert.equal(section.children[3].rel, 'noopener noreferrer');
  assert.equal(section.children[4].href, 'https://news.google.com/search?q=A%20%26%20B%3F');
});

test('shows attributed review for an exact match and rejects unsafe citation URLs', async () => {
  const scan = { id: 'one', input: 'A claim', inputType: 'text', credibilityScore: 50, riskLevel: 'Medium', warnings: [], summary: 'Example', claims: [{ claim: 'A claim', score: 50, rationale: 'Check' }], evidence: { status: 'available', factCheckStatus: 'available', factChecks: [], claimAssessments: [{ claimIndex: 0, status: 'reviewed', reviews: [{ publisher: 'Example fact checker', rating: 'False', url: 'https://example.com/check', date: '2026-01-01' }, { publisher: 'Bad', rating: 'True', url: 'javascript:alert(1)' }] }] } };
  const view = popup([scan]);
  await tick();
  view.elements.get('history-list').children[0].children[0].click();
  const result = view.elements.get('result');
  const list = result.children.find(child => child.children?.[0]?.textContent === 'A claim');
  const row = list.children[0];
  assert.equal(row.children[1].href, 'https://example.com/check');
  assert.match(row.children[1].textContent, /Example fact checker: False/);
  assert.equal(row.children.length, 2);
});
