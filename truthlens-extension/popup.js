const input = document.getElementById("input");
const status = document.getElementById("status");
const resultNode = document.getElementById("result");
const scanButton = document.getElementById("scan");
const pageButton = document.getElementById("page");
const historyList = document.getElementById("history-list");
const historyMessage = document.getElementById("history-message");
const clearHistory = document.getElementById("clear-history");
const clearConfirm = document.getElementById("clear-confirm");
let generation = 0;
let countdownTimer;
let historyGeneration = 0;

function item(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = String(value ?? "");
  if (className) node.className = className;
  return node;
}

async function refreshHistory() {
  const current = ++historyGeneration;
  try {
    const { recentScans } = await chrome.storage.local.get("recentScans");
    if (current !== historyGeneration) return;
    const scans = Array.isArray(recentScans) ? recentScans.filter(scan => scan && typeof scan.id === "string" && typeof scan.input === "string" && Number.isFinite(scan.credibilityScore) && Array.isArray(scan.warnings) && Array.isArray(scan.claims)) : [];
    historyList.replaceChildren();
    clearHistory.hidden = scans.length === 0;
    historyMessage.textContent = scans.length ? "" : "No recent scans yet.";
    for (const scan of scans.slice(0, 20)) {
      const row = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "history-item";
      const title = item("span", scan.input, "history-title");
      const score = item("span", `${scan.credibilityScore}/100`, "history-score");
      button.append(title, score);
      button.addEventListener("click", () => {
        if (scanButton.disabled) return;
        clearInterval(countdownTimer);
        clearConfirm.hidden = true;
        status.textContent = "Showing a saved scan. Run it again for an updated assessment.";
        input.value = scan.input;
        render(scan);
        resultNode.scrollIntoView({ block: "nearest" });
      });
      row.appendChild(button);
      historyList.appendChild(row);
    }
  } catch {
    if (current === historyGeneration) historyMessage.textContent = "Recent scans could not be loaded.";
  }
}

function render(result) {
  resultNode.replaceChildren();
  resultNode.hidden = false;
  resultNode.appendChild(item("h2", `${result.credibilityScore}/100`));
  resultNode.appendChild(item("p", `${result.riskLevel} risk`, String(result.riskLevel).toLowerCase()));
  resultNode.appendChild(item("p", result.summary));
  if (result.engine === "heuristic") resultNode.appendChild(item("p", "Heuristic estimate", "note"));
  for (const warning of result.warnings ?? []) resultNode.appendChild(item("p", warning, "note"));
  if (result.claims?.length) {
    const list = document.createElement("ul");
    for (const claim of result.claims) list.appendChild(item("li", `${claim.claim} — ${claim.score}/100. ${claim.rationale}`));
    resultNode.appendChild(list);
  }
}

async function scan(value, inputType) {
  const current = ++generation;
  clearInterval(countdownTimer);
  scanButton.disabled = pageButton.disabled = true;
  status.textContent = "Scanning…";
  resultNode.hidden = true;
  try {
    const response = await chrome.runtime.sendMessage({ type: "TRUTHLENS_ANALYZE", input: value, inputType });
    if (current !== generation) return;
    if (!response || response.error) {
      status.textContent = response?.error || "The extension could not reach its background worker.";
      if (response?.retryAfterSeconds > 0) {
        let seconds = response.retryAfterSeconds;
        countdownTimer = setInterval(() => {
          status.textContent = seconds > 0 ? `${response.error} Try again in ${seconds--}s.` : "You can try again now.";
          if (seconds < 0) clearInterval(countdownTimer);
        }, 1000);
      }
    } else {
      status.textContent = "";
      render(response.result);
    }
  } catch (error) {
    if (current === generation) status.textContent = error.message;
  } finally {
    if (current === generation) scanButton.disabled = pageButton.disabled = false;
  }
}

scanButton.addEventListener("click", () => {
  const value = input.value.trim();
  scan(/^www\./i.test(value) ? `https://${value}` : value,
    /^(https?:\/\/|www\.)/i.test(value) ? "url" : "text");
});
input.addEventListener("keydown", event => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !scanButton.disabled) {
    event.preventDefault();
    scanButton.click();
  }
});
clearHistory.addEventListener("click", () => { clearConfirm.hidden = false; });
document.getElementById("cancel-clear").addEventListener("click", () => { clearConfirm.hidden = true; clearHistory.focus(); });
document.getElementById("confirm-clear").addEventListener("click", async () => {
  const button = document.getElementById("confirm-clear");
  button.disabled = true;
  try {
    await chrome.storage.local.remove("recentScans");
    clearConfirm.hidden = true;
    await refreshHistory();
  } catch { historyMessage.textContent = "Could not clear recent scans. Please try again."; }
  finally { button.disabled = false; }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.recentScans) void refreshHistory();
});
void refreshHistory();
pageButton.addEventListener("click", async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.url && /^https?:\/\//i.test(tab.url)) { scan(tab.url, "url"); return; }
    status.textContent = "This page cannot be scanned. Open a public HTTP or HTTPS webpage.";
  } catch {
    status.textContent = "Could not read the current page. Try pasting its URL instead.";
  }
});
document.getElementById("web").addEventListener("click", () => {
  const url = globalThis.TRUTHLENS_CONFIG.webAppUrl;
  if (!/^https:\/\//i.test(url)) { status.textContent = "The companion website is not configured yet."; return; }
  chrome.tabs.create({ url });
});
