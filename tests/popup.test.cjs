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
  vm.runInNewContext(fs.readFileSync('truthlens-extension/popup.js', 'utf8'), { document, chrome, globalThis: { TRUTHLENS_CONFIG: {} }, setInterval, clearInterval, Number, Array, String });
  return { elements, get calls() { return scanCalls; }, get scans() { return scans; } };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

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
