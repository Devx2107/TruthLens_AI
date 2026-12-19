// Shared by Vite, the popup and the isolated content script. Only the live
// view owns this response. Never attach it to a scan or use it for scoring.
(() => {
  function secureUrl(value) {
    if (typeof value !== "string" || !value.startsWith("https://")) throw new Error();
    const url = new URL(value);
    if (url.username || url.password) throw new Error();
    return url;
  }

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function display({ provider, insufficient, modelUnavailable, verdict, answer, sources }) {
    if (!["Wikipedia", "Tavily"].includes(provider) || !Array.isArray(sources)) throw new Error();
    const nodes = [];
    if (insufficient === true) {
      nodes.push(element("p", modelUnavailable ?
        "AI analysis unavailable. These links are leads only. The claim remains unverified." :
        "Insufficient cited evidence. This claim remains unverified."));
    } else {
      if (!["Supported", "Contradicted", "Mixed evidence"].includes(verdict) ||
          typeof answer !== "string" || !answer.trim() || !sources.length) throw new Error();
      const heading = element("strong", verdict);
      heading.style.cssText = "display:block;margin-top:12px";
      nodes.push(heading, element("p", answer));
    }

    for (const source of sources) {
      const url = secureUrl(source.url);
      if (typeof source.title !== "string" || !source.title.trim()) throw new Error();
      const link = element("a", source.title);
      link.href = url.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.style.cssText = "display:block;color:inherit;text-decoration:underline;overflow-wrap:anywhere;margin-top:10px";
      nodes.push(link, element("small", url.hostname));
      if (!insufficient) {
        if (!["supports", "contradicts"].includes(source.stance) || typeof source.quote !== "string" || !source.quote.trim()) throw new Error();
        const excerpt = element("p", (source.stance === "supports" ? "Supports" : "Contradicts") + " · “" + source.quote + "”");
        excerpt.style.cssText = "margin:4px 0 8px;padding-left:8px;border-left:2px solid #0891b2";
        nodes.push(excerpt);
      }
    }
    if (sources.length) {
      const note = element("small", provider === "Wikipedia" ?
        "English Wikipedia contributors · excerpts may be incomplete. Check the article and its references." :
        "Web excerpts via Tavily. Check the original sources and dates.");
      if (provider === "Wikipedia") {
        const license = element("a", " CC BY-SA 4.0");
        license.href = "https://creativecommons.org/licenses/by-sa/4.0/";
        license.target = "_blank";
        license.rel = "noopener noreferrer";
        license.style.cssText = "color:inherit;text-decoration:underline";
        note.appendChild(license);
      }
      nodes.push(note);
    }
    return nodes;
  }

  async function extensionRequest(input) {
    const response = await chrome.runtime.sendMessage({ type: "TRUTHLENS_RESEARCH", input });
    if (!response?.data) throw new Error("Research unavailable", { cause: response?.status });
    return response.data;
  }

  globalThis.mountTruthLensResearch = (host, claim, request = extensionRequest) => {
    if (window.top !== window || typeof claim !== "string" || !claim.trim()) return;
    if (claim.length > 500) {
      host.appendChild(element("p", "Scan a shorter claim (up to 500 characters) for live research."));
      return;
    }
    const prompt = element("p", "Checks this public claim with English Wikipedia or Tavily and, when enabled, Groq. Live findings are excluded from saved scans and shares.");
    prompt.style.cssText = "margin:10px 0 6px;font-size:12px;line-height:1.5";
    const button = element("button", "Check sources");
    button.type = "button";
    button.style.cssText = "background:#155e75;color:white;border:0;border-radius:9px;padding:9px 12px;font:bold 13px system-ui;cursor:pointer;margin:3px 0";
    const output = document.createElement("div");
    output.setAttribute("role", "status");
    output.style.cssText = "font-size:14px;line-height:1.55;min-width:0";
    host.append(prompt, button, output);
    let generation = 0;
    function reset() {
      generation++;
      output.replaceChildren();
      button.disabled = false;
      button.textContent = "Check sources";
    }
    window.addEventListener("pagehide", reset);
    button.addEventListener("click", async event => {
      if (!event.isTrusted || button.disabled) return;
      const current = ++generation;
      button.disabled = true;
      output.textContent = "Checking sources…";
      try {
        const data = await request(claim);
        if (current !== generation || !host.isConnected) return;
        output.replaceChildren(...display(data));
      } catch (error) {
        if (current !== generation) return;
        output.textContent = (error?.status ?? error?.cause) === 429 ? "Research limit reached. Try again later." :
          "Live research could not be displayed. This claim remains unverified.";
      } finally {
        if (current === generation) {
          button.disabled = false;
          button.textContent = "Check again";
        }
      }
    });
    return () => {
      window.removeEventListener("pagehide", reset);
      reset();
      host.replaceChildren();
    };
  };
})();
