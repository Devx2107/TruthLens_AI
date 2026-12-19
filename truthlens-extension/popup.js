const input = document.getElementById("input");
const status = document.getElementById("status");
const resultNode = document.getElementById("result");
const scanButton = document.getElementById("scan");
const pageButton = document.getElementById("page");
const historyList = document.getElementById("history-list");
const historyMessage = document.getElementById("history-message");
const clearHistory = document.getElementById("clear-history");
const clearConfirm = document.getElementById("clear-confirm");
const webApp = globalThis.TRUTHLENS_CONFIG.webAppUrl;
function validWebAppUrl(value) {
  try {
    const url = new URL(value);
    return !url.username && !url.password &&
      (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)));
  } catch { return false; }
}
if (validWebAppUrl(webApp)) {
  const privacy = document.getElementById("privacy");
  privacy.href = new URL("/privacy.html", webApp).href;
  privacy.hidden = false;
}
const researchViews = [];
function clearResearch() {
  for (const dispose of researchViews.splice(0)) dispose?.();
}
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
        status.textContent = "Live citations are excluded from history. Scan again to refresh published reviews.";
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
  clearResearch();
  resultNode.replaceChildren();
  resultNode.hidden = false;
  resultNode.appendChild(item("h2", `Model estimate: ${result.credibilityScore}/100`));
  resultNode.appendChild(item("p", `Estimated ${result.riskLevel} risk`, String(result.riskLevel).toLowerCase()));
  resultNode.appendChild(item("p", result.summary));
  resultNode.appendChild(item("p", "Scores and verdicts are model estimates, not verified fact checks.", "note"));
  const evidence = result.evidence;
  const section = item("section", "", "verification evidence");
  section.appendChild(item("h3", "Evidence and fact checks"));
  if (evidence?.factCheckStatus === "available" && evidence.status !== "available") section.appendChild(item("p", "No exact matching review found. This does not prove the claim true or false.", "hint"));
  section.appendChild(item("p", "Fact-check search: Google Fact Check Tools. Related results can be about a different claim. Compare wording, date and context.", "hint"));
  if (!evidence || evidence.factCheckStatus !== "available") section.appendChild(item("p", "Fact-check search was unavailable.", "hint"));
  else if (!evidence.factChecks?.length) section.appendChild(item("p", "No matching fact checks found.", "hint"));
  for (const check of Array.isArray(evidence?.factChecks) ? evidence.factChecks : []) {
    section.appendChild(item("p", check.claim));
    appendSafeLink(section, `${check.publisher} · ${check.rating}${check.date ? ` · ${check.date}` : ""}`, check.url);
  }
  if (evidence?.checkedAt) section.appendChild(item("p", `Evidence checked: ${evidence.checkedAt}`, "hint"));
  resultNode.appendChild(section);
  if (result.engine === "heuristic") resultNode.appendChild(item("p", "Heuristic estimate", "note"));
  for (const warning of result.warnings ?? []) resultNode.appendChild(item("p", warning, "note"));
  if (result.claims?.length) {
    const list = document.createElement("ul");
    for (const [index, claim] of result.claims.entries()) {
      const row = item("li", claim.claim);
      const assessment = evidence?.claimAssessments?.find(entry => entry.claimIndex === index);
      if (assessment?.status === "reviewed" && Array.isArray(assessment.reviews) && assessment.reviews.length) {
        row.appendChild(item("p", "Matching wording found. Check the original review's date and context:", "hint"));
        for (const review of assessment.reviews) appendSafeLink(row, `${review.publisher}: ${review.rating}${review.date ? ` · ${review.date}` : ""}`, review.url);
      } else {
        row.appendChild(item("p", assessment?.status === "not_searched" ? "Outside the automatic review search limit." : assessment?.status === "no_match" ? "No exact matching review." : "Published review unavailable.", "hint"));
        if (result.researchAvailable) {
          const host = document.createElement("div");
          row.appendChild(host);
          researchViews.push(globalThis.mountTruthLensResearch(host, claim.claim));
        } else row.appendChild(item("p", "Live research unavailable. Claim unverified.", "hint"));
      }
      list.appendChild(row);
    }
    resultNode.appendChild(list);
  }
  const candidate = result.claims?.find(claim => typeof claim?.claim === "string" && claim.claim.trim())?.claim ||
    (result.inputType === "url" ? result.sourceTitle : result.input);
  const query = Array.from((typeof candidate === "string" ? candidate : "").trim().replace(/\s+/g, " ")).slice(0, 160).join("");
  if (query) {
    const verification = item("section", "", "verification");
    verification.appendChild(item("h3", "Check this claim yourself"));
    verification.appendChild(item("p", "Compare independent reporting and look for the original evidence. These searches are starting points, not verified sources.", "hint"));
    verification.appendChild(item("p", `Search text sent to Google when you open a link: “${query}”`, "hint"));
    for (const [label, base] of [["Search the claim ↗", "https://www.google.com/search?q="], ["Find news coverage ↗", "https://news.google.com/search?q="]]) {
      const link = item("a", label, "verification-link");
      link.href = base + encodeURIComponent(query);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      verification.appendChild(link);
    }
    resultNode.appendChild(verification);
  }
}

function appendSafeLink(parent, label, value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return;
    const link = item("a", `${label} ↗`, "verification-link");
    link.href = url.href; link.target = "_blank"; link.rel = "noopener noreferrer";
    parent.appendChild(link);
  } catch { /* Ignore malformed links in stored or shared results. */ }
}

async function scan(value, inputType) {
  clearResearch();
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
    clearResearch();
    resultNode.replaceChildren();
    resultNode.hidden = true;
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
  if (!validWebAppUrl(url)) { status.textContent = "The companion website is not configured yet."; return; }
  chrome.tabs.create({ url });
});
