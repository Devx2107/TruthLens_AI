(() => {
  if (globalThis.truthLensOverlayInstalled) return;
  globalThis.truthLensOverlayInstalled = true;
  let activeRequest = null;
  let timer = null;
  const researchViews = [];
  function clearResearch() {
    for (const dispose of researchViews.splice(0)) dispose?.();
  }
  const host = document.createElement("div");
  host.style.cssText = "all:initial;position:fixed;top:20px;right:20px;z-index:2147483647";
  document.documentElement.appendChild(host);
  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `*{box-sizing:border-box} .card{width:min(340px,calc(100vw - 40px));max-height:80vh;overflow:auto;background:#0b1324;color:#e2e8f0;border:1px solid #334155;border-radius:16px;box-shadow:0 20px 60px #0008;font:13px/1.5 system-ui,sans-serif}header{display:flex;align-items:center;justify-content:space-between;padding:12px 15px;border-bottom:1px solid #334155;color:#22d3ee;font-weight:700}button{border:0;background:none;color:#cbd5e1;cursor:pointer;font-size:20px}main{padding:15px}h2{margin:0 0 8px;font-size:28px;color:white}p{margin:7px 0;overflow-wrap:anywhere}ul{padding-left:18px}li{margin:6px 0}.low{color:#6ee7b7}.medium{color:#fde68a}.high,.error{color:#fda4af}.note{color:#fcd34d}.muted{color:#94a3b8}`;
  shadow.appendChild(style);
  const card = document.createElement("div");
  card.className = "card";
  shadow.appendChild(card);

  function element(tag, content, className) {
    const node = document.createElement(tag);
    node.textContent = String(content ?? "");
    if (className) node.className = className;
    return node;
  }

  function sourceLink(parent, label, value) {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password) return;
      const link = element("a", `${label} ↗`);
      link.href = url.href; link.target = "_blank"; link.rel = "noopener noreferrer";
      link.style.cssText = "display:block;color:#67e8f9;overflow-wrap:anywhere;margin:4px 0";
      parent.appendChild(link);
    } catch { /* Ignore invalid links. */ }
  }

  function frame() {
    clearResearch();
    host.style.display = "block";
    card.replaceChildren();
    const header = document.createElement("header");
    header.appendChild(element("span", "TruthLens AI"));
    const close = element("button", "×");
    close.type = "button";
    close.addEventListener("click", () => { clearResearch(); activeRequest = null; host.style.display = "none"; clearInterval(timer); });
    header.appendChild(close);
    card.appendChild(header);
    const main = document.createElement("main");
    card.appendChild(main);
    return main;
  }

  chrome.runtime.onMessage.addListener(message => {
    if (message.type === "TRUTHLENS_LOADING") {
      activeRequest = message.requestId;
      frame().appendChild(element("p", "Scanning selected text…", "muted"));
    } else if (message.requestId === activeRequest && message.type === "TRUTHLENS_RESULT") {
      const result = message.result;
      const main = frame();
      main.appendChild(element("h2", `Model estimate: ${result.credibilityScore}/100`));
      main.appendChild(element("p", `Estimated ${result.riskLevel} risk`, String(result.riskLevel).toLowerCase()));
      main.appendChild(element("p", result.summary));
      main.appendChild(element("p", "Scores and verdicts are model estimates, not verified fact checks.", "note"));
      const evidence = result.evidence;
      main.appendChild(element("h3", "Evidence and fact checks"));
      if (evidence?.factCheckStatus === "available" && evidence.status !== "available") main.appendChild(element("p", "No exact matching review found; this does not prove the claim true or false.", "muted"));
      main.appendChild(element("p", "Fact-check search: Google Fact Check Tools. Related results may cover different claims. Compare wording, date and context.", "muted"));
      if (!evidence || evidence.factCheckStatus !== "available") main.appendChild(element("p", "Fact-check search was unavailable.", "muted"));
      else if (!evidence.factChecks?.length) main.appendChild(element("p", "No matching fact checks found.", "muted"));
      for (const check of Array.isArray(evidence?.factChecks) ? evidence.factChecks : []) {
        main.appendChild(element("p", check.claim));
        sourceLink(main, `${check.publisher} · ${check.rating}${check.date ? ` · ${check.date}` : ""}`, check.url);
      }
      if (result.engine === "heuristic") main.appendChild(element("p", "Heuristic estimate", "note"));
      for (const warning of result.warnings ?? []) main.appendChild(element("p", warning, "note"));
      if (result.claims?.length) {
        const list = document.createElement("ul");
        for (const [index, claim] of result.claims.entries()) {
          const row = element("li", claim.claim);
          const assessment = evidence?.claimAssessments?.find(entry => entry.claimIndex === index);
          if (assessment?.status === "reviewed" && Array.isArray(assessment.reviews) && assessment.reviews.length) {
            row.appendChild(element("p", "Matching wording found. Check the original review's date and context:", "muted"));
            for (const review of assessment.reviews) sourceLink(row, `${review.publisher}: ${review.rating}${review.date ? ` · ${review.date}` : ""}`, review.url);
          } else {
            row.appendChild(element("p", assessment?.status === "not_searched" ? "Outside the automatic review search limit." : assessment?.status === "no_match" ? "No exact matching review." : "Published review unavailable.", "muted"));
            if (result.researchAvailable) {
              const panel = document.createElement("div");
              row.appendChild(panel);
              researchViews.push(globalThis.mountTruthLensResearch(panel, claim.claim));
            } else row.appendChild(element("p", "Live research unavailable. Claim unverified.", "muted"));
          }
          list.appendChild(row);
        }
        main.appendChild(list);
      }
    } else if (message.requestId === activeRequest && message.type === "TRUTHLENS_ERROR") {
      const main = frame();
      const error = element("p", message.message, "error");
      main.appendChild(error);
      clearInterval(timer);
      if (message.retryAfterSeconds > 0) {
        let seconds = message.retryAfterSeconds;
        const countdown = element("p", `Try again in ${seconds}s.`);
        main.appendChild(countdown);
        timer = setInterval(() => {
          seconds -= 1;
          countdown.textContent = seconds > 0 ? `Try again in ${seconds}s.` : "You can try again now.";
          if (seconds <= 0) clearInterval(timer);
        }, 1000);
      }
    }
  });
})();
