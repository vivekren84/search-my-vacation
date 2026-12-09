/**
 * SMV Claude Bridge — claude-content.js
 * Runs on: https://claude.ai/*
 * R1.5.6.1 M2 — EPIC 2
 *
 * 1. Ensures new chats ALWAYS start inside "Itinerary Generating Template" project.
 * 2. Captures generated PDFs via MAIN-world hook (URL.createObjectURL / fetch)
 *    as well as DOM links, embedded frames, or triggering the file card download.
 * 3. Never turns Claude's internal advisor cost/note summary into a fake client PDF.
 */

(function () {
  "use strict";

  if (window.__SMV_CLAUDE_BRIDGE_LOADED__) return;
  window.__SMV_CLAUDE_BRIDGE_LOADED__ = true;

  const TARGET_PROJECT_REGEX = /Itinerary\s+Generating\s+Template/i;

  let currentTaskId = null;
  let floatingBtn = null;
  let activeObserver = null;
  let activeTimeoutHandle = null;
  let activeStableTimer = null;
  let latestCapturedPdf = null; // { pdfBase64, pdfFileName, capturedAt }

  let activeEvaluateFn = null;

  // ── 0. Listen for PDF blobs captured by claude-main-hook.js ──────────────
  window.addEventListener("message", (event) => {
    if (event.source !== window || !event.data || typeof event.data !== "object") return;
    if (event.data.type === "SMV_CLAUDE_PDF_CAPTURED" && event.data.pdfBase64) {
      latestCapturedPdf = {
        pdfBase64: event.data.pdfBase64,
        pdfFileName: event.data.pdfFileName || "SMV_Claude_Itinerary.pdf",
        capturedAt: Date.now(),
      };
      if (typeof activeEvaluateFn === "function") {
        activeEvaluateFn();
      }
    }
  });

  // ── 1. Listen for INJECT_PROMPT from background ───────────────────────────
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== "INJECT_PROMPT") return;
    currentTaskId = msg.taskId;
    latestCapturedPdf = null;
    void handleInjectPrompt(msg.prompt, msg.taskId);
    sendResponse({ ok: true });
    return true;
  });

  // ── 2. Ensure we're inside "Itinerary Generating Template" project ────────
  function findTemplateProjectElement() {
    // Priority 1: <a href*="/project/..."> links anywhere (sidebar or /projects grid)
    const links = Array.from(document.querySelectorAll('a[href*="/project/"]'));
    for (const a of links) {
      const label = (a.textContent || a.getAttribute("aria-label") || "").trim();
      if (TARGET_PROJECT_REGEX.test(label) && a.href) {
        return { kind: "link", url: a.href, el: a };
      }
    }

    // Priority 2: Clickable project cards / pinned items in sidebar or /projects
    const clickables = Array.from(
      document.querySelectorAll(
        'nav a, nav [role="button"], aside a, aside [role="button"], main a, main [role="button"], main button, [data-testid*="project"]'
      )
    );
    for (const el of clickables) {
      const label = (el.textContent || el.getAttribute("aria-label") || "").trim();
      if (TARGET_PROJECT_REGEX.test(label) && label.length < 120) {
        const anchor = el.closest("a") || el.querySelector("a[href*='/project/']");
        if (anchor?.href && /\/project\//.test(anchor.href)) {
          return { kind: "link", url: anchor.href, el: anchor };
        }
        return { kind: "click", url: null, el };
      }
    }
    return null;
  }

  async function waitForTemplateProjectElement(timeoutMs = 5000) {
    const immediate = findTemplateProjectElement();
    if (immediate) return immediate;

    return new Promise((resolve) => {
      const obs = new MutationObserver(() => {
        const found = findTemplateProjectElement();
        if (found) {
          obs.disconnect();
          resolve(found);
        }
      });
      obs.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => {
        obs.disconnect();
        resolve(findTemplateProjectElement());
      }, timeoutMs);
    });
  }

  function waitForProjectUrl(timeoutMs = 5000) {
    return new Promise((resolve) => {
      const start = Date.now();
      const iv = setInterval(() => {
        if (/^\/project\/[^/]+/.test(window.location.pathname || "")) {
          clearInterval(iv);
          resolve(window.location.href);
        } else if (Date.now() - start >= timeoutMs) {
          clearInterval(iv);
          resolve(null);
        }
      }, 200);
    });
  }

  async function handleInjectPrompt(prompt, taskId) {
    const path = window.location.pathname || "";
    const inProjectLanding = /^\/project\/[^/]+/.test(path);

    if (!inProjectLanding) {
      const target = await waitForTemplateProjectElement(path === "/projects" ? 6000 : 2500);
      if (target) {
        if (target.kind === "link" && target.url) {
          chrome.runtime.sendMessage({ type: "SAVE_PROJECT_URL", projectUrl: target.url });
          chrome.runtime.sendMessage({
            type: "NAVIGATE_AND_RESUME_TASK",
            url: target.url,
            taskId,
          });
          return;
        }
        if (target.kind === "click" && target.el) {
          target.el.click();
          const newProjectUrl = await waitForProjectUrl(5000);
          if (newProjectUrl) {
            chrome.runtime.sendMessage({ type: "SAVE_PROJECT_URL", projectUrl: newProjectUrl });
            setTimeout(() => injectPromptWhenReady(prompt, taskId), 900);
            return;
          }
        }
      }

      if (path !== "/projects") {
        chrome.runtime.sendMessage({
          type: "NAVIGATE_AND_RESUME_TASK",
          url: "https://claude.ai/projects",
          taskId,
        });
        return;
      }

      // On /projects and still not found — warn instead of running outside the project
      showBannerNotice(
        "⚠️ Could not find 'Itinerary Generating Template' automatically. Please open your project once — Bridge will remember it.",
        true
      );
      return;
    }

    // Inside /project/<id> — verify & save this project URL if it matches
    const heading = document.body?.innerText?.slice(0, 1500) || "";
    if (TARGET_PROJECT_REGEX.test(heading)) {
      chrome.runtime.sendMessage({ type: "SAVE_PROJECT_URL", projectUrl: window.location.href });
    }

    injectPromptWhenReady(prompt, taskId);
  }

  function showBannerNotice(text, isWarning = false) {
    const existing = document.getElementById("smv-bridge-notice");
    if (existing) existing.remove();
    const banner = document.createElement("div");
    banner.id = "smv-bridge-notice";
    banner.textContent = text;
    Object.assign(banner.style, {
      position: "fixed",
      top: "16px",
      right: "16px",
      zIndex: "999999",
      padding: "10px 16px",
      borderRadius: "10px",
      background: isWarning ? "#7F1D1D" : "#0F172A",
      color: "#FFFFFF",
      border: `1px solid ${isWarning ? "#F87171" : "#F5951C"}`,
      fontSize: "12px",
      fontWeight: "600",
      fontFamily: "system-ui, sans-serif",
      boxShadow: "0 4px 20px rgba(0,0,0,0.35)",
      maxWidth: "380px",
    });
    document.body.appendChild(banner);
    setTimeout(() => banner.remove(), 8000);
  }

  function injectPromptWhenReady(prompt, taskId) {
    const baselineText = extractAssistantText();
    const baselineCount = countAssistantNodes();
    const baselinePdfCount = countPdfCandidates();

    waitForElement(
      'div[contenteditable="true"].ProseMirror, div[contenteditable="true"][data-placeholder], div[contenteditable="true"]',
      10000
    )
      .then((editor) => {
        injectText(editor, prompt);
        setTimeout(() => {
          clickSend();
          waitForStreamingComplete(taskId, baselineText, baselineCount, baselinePdfCount);
        }, 650);
      })
      .catch(() => {
        console.warn("[SMV Bridge] Claude editor not found within 10s.");
      });
  }

  function injectText(editor, text) {
    editor.focus();

    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.selectNodeContents(editor);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    const inserted = document.execCommand("insertText", false, text);

    if (!inserted || !editor.textContent || !editor.textContent.trim()) {
      editor.textContent = "";
      const lines = String(text || "").split("\n");
      for (const line of lines) {
        const p = document.createElement("p");
        p.textContent = line || "\u200B";
        editor.appendChild(p);
      }
      editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      editor.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  function clickSend() {
    const selectors = [
      'button[data-testid="send-button"]',
      'button[aria-label*="send" i]',
      'button[type="submit"]',
      "button.send-button",
    ];
    for (const sel of selectors) {
      const btn = document.querySelector(sel);
      if (btn && !btn.disabled) {
        btn.click();
        return;
      }
    }
    console.warn("[SMV Bridge] Send button not found — advisor may press Enter manually.");
  }

  // ── 3. Wait for streaming + PDF/artifact generation to finish ────────────
  function looksLikeAdvisorNoteOrIntro(text) {
    if (!text) return true;
    const t = text.trim();
    if (t.length < 400) return true;
    if (
      /I've built the itinerary PDF|Net DMC cost|SMV margin|The 2026 cards in your folder|Reading those now/i.test(t) &&
      !/\bDay\s*0?1\b[\s\S]{80,}\bDay\s*0?2\b/i.test(t)
    ) {
      return true;
    }
    return false;
  }

  function waitForStreamingComplete(taskId, baselineText, baselineCount, baselinePdfCount) {
    if (activeObserver) activeObserver.disconnect();
    clearTimeout(activeTimeoutHandle);
    clearTimeout(activeStableTimer);

    let lastText = baselineText;
    let sawNewOrStreaming = false;
    let finished = false;
    let settledAt = 0;
    let heartbeatTimer = null;
    const TIMEOUT = 10 * 60 * 1000;
    const STABLE_MS = 2800;
    const PDF_WAIT_GRACE_MS = 120000;

    function complete() {
      if (finished) return;
      finished = true;
      activeEvaluateFn = null;
      clearTimeout(activeTimeoutHandle);
      clearTimeout(activeStableTimer);
      clearInterval(heartbeatTimer);
      if (activeObserver) activeObserver.disconnect();
      setFloatingButtonLabel("⏳ Auto-capturing PDF & syncing to SMV…");
      void extractAndSend(taskId);
    }

    activeTimeoutHandle = setTimeout(complete, TIMEOUT);

    function evaluate() {
      if (finished) return;
      const stopBtn = document.querySelector(
        'button[aria-label*="Stop" i], button[data-testid="stop-button"]'
      );
      const isBusy = Boolean(
        stopBtn ||
          document.querySelector('[data-is-streaming="true"], [aria-busy="true"]')
      );
      const currentText = extractAssistantText();
      const currentCount = countAssistantNodes();
      const pdfCount = countPdfCandidates();
      const hasCapturedPdf = Boolean(latestCapturedPdf || pdfCount > baselinePdfCount);

      if (isBusy || currentCount > baselineCount || hasCapturedPdf || (currentText && currentText !== baselineText)) {
        sawNewOrStreaming = true;
      }

      if (!sawNewOrStreaming) return;

      if (!isBusy && (currentText || hasCapturedPdf)) {
        if (!settledAt) settledAt = Date.now();
        // If no PDF is captured yet and text is an intro or advisor summary, keep polling up to 2 min
        if (!hasCapturedPdf && looksLikeAdvisorNoteOrIntro(currentText) && Date.now() - settledAt < PDF_WAIT_GRACE_MS) {
          setFloatingButtonLabel("⏳ Waiting for Claude PDF…");
          if (!activeStableTimer) {
            activeStableTimer = setTimeout(() => {
              activeStableTimer = null;
              evaluate();
            }, 1500);
          }
          return;
        }

        // Only reset stable timer when text actually changes (never starve on hasCapturedPdf === true)
        if (currentText !== lastText || !activeStableTimer) {
          lastText = currentText;
          clearTimeout(activeStableTimer);
          activeStableTimer = setTimeout(complete, STABLE_MS);
        }
      } else if (isBusy) {
        settledAt = 0;
        setFloatingButtonLabel("🤖 Claude generating itinerary… (auto-sync armed)");
        clearTimeout(activeStableTimer);
        activeStableTimer = null;
      }
    }

    activeEvaluateFn = evaluate;
    let evalScheduled = false;
    activeObserver = new MutationObserver((mutations) => {
      // Ignore our own floating-button text updates to prevent MutationObserver recursion
      if (
        floatingBtn &&
        mutations.every((m) => m.target === floatingBtn || floatingBtn.contains(m.target))
      ) {
        return;
      }
      if (!evalScheduled) {
        evalScheduled = true;
        setTimeout(() => {
          evalScheduled = false;
          evaluate();
        }, 250);
      }
    });
    activeObserver.observe(document.body, { childList: true, subtree: true });
    heartbeatTimer = setInterval(evaluate, 2000);
    showFloatingButton(taskId);
    setFloatingButtonLabel("🤖 Bridge watching Claude…");
  }

  // ── 4. Extract generated PDF (if present) + assistant/artifact text ──────
  const ASSISTANT_SELECTORS = [
    ".message-content.assistant .prose",
    "[data-testid='message-content'] .prose",
    "[data-testid*='chat-message'] .prose",
    "[data-is-streaming] .prose",
    ".font-claude-response",
    ".font-claude-message",
    ".standard-markdown",
    ".prose",
  ];

  function countAssistantNodes() {
    let maxCount = 0;
    for (const sel of ASSISTANT_SELECTORS) {
      const nodes = document.querySelectorAll(sel);
      if (nodes.length > maxCount) maxCount = nodes.length;
    }
    return maxCount;
  }

  function extractAssistantText() {
    const artifactNodes = document.querySelectorAll(
      '[data-testid*="artifact"] .prose, [data-testid*="artifact"] .standard-markdown, [class*="artifact"] .prose, [data-testid="artifact-content"]'
    );
    if (artifactNodes.length > 0) {
      for (let i = artifactNodes.length - 1; i >= 0; i--) {
        const artText = artifactNodes[i].innerText?.trim();
        if (artText && artText.length > 300) return artText;
      }
    }

    // Prefer the most recent assistant block that looks like a full itinerary or substantial content,
    // so a short closing remark ("Let me know if you'd like changes") never hides the itinerary above it.
    let bestFallback = "";
    for (const sel of ASSISTANT_SELECTORS) {
      const nodes = Array.from(document.querySelectorAll(sel));
      if (nodes.length === 0) continue;
      const tail = nodes.slice(-4).reverse();
      for (const node of tail) {
        const text = node.innerText?.trim() || "";
        if (!text) continue;
        if (/\bDay\s*0?1\b/i.test(text) && text.length >= 300) {
          return text;
        }
        if (text.length > bestFallback.length) {
          bestFallback = text;
        }
      }
      if (bestFallback.length >= 400) return bestFallback;
    }
    return bestFallback.length > 60 ? bestFallback : "";
  }

  function collectPdfUrls() {
    const urls = [];
    const seen = new Set();

    function addCandidate(url, name) {
      if (!url || seen.has(url)) return;
      seen.add(url);
      urls.push({ url, name: name || "" });
    }

    const anchors = Array.from(document.querySelectorAll("a[href]")).reverse();
    for (const a of anchors) {
      const href = a.href || "";
      const dl = a.getAttribute("download") || "";
      const txt = a.textContent?.trim() || "";
      const aria = a.getAttribute("aria-label") || "";
      const title = a.getAttribute("title") || "";
      const combined = `${href} ${dl} ${txt} ${aria} ${title}`;
      if (
        href.startsWith("blob:") ||
        /\.pdf(\b|\?|$)/i.test(combined) ||
        /\/files\/|\/download|wiggle\/download-file/i.test(href)
      ) {
        const bestName = /\.pdf/i.test(dl) ? dl : /\.pdf/i.test(txt) ? txt : "";
        addCandidate(href, bestName);
      }
    }

    const frames = Array.from(
      document.querySelectorAll(
        'iframe[src^="blob:"], iframe[src*=".pdf" i], embed[type="application/pdf"], object[type="application/pdf"]'
      )
    ).reverse();
    for (const f of frames) {
      const src = f.getAttribute("src") || f.getAttribute("data") || "";
      const title = f.getAttribute("title") || f.getAttribute("aria-label") || "";
      addCandidate(src, title);
    }

    if (typeof performance !== "undefined" && performance.getEntriesByType) {
      const resEntries = performance.getEntriesByType("resource").slice().reverse();
      for (const entry of resEntries) {
        const u = entry.name || "";
        if (u.startsWith("https://claude.ai/api/") && /download-file|\/files\/|\.pdf/i.test(u)) {
          addCandidate(u, "");
        }
      }
    }

    return urls;
  }

  function countPdfCandidates() {
    let count = collectPdfUrls().length;
    const cards = document.querySelectorAll('button, [role="button"], [data-testid*="artifact"]');
    for (const el of cards) {
      const text = (el.textContent || "").trim();
      if (
        text.length > 0 &&
        text.length < 260 &&
        (/Document\s*[·•]\s*PDF/i.test(text) || /\b[A-Za-z0-9_-]+\.pdf\b/i.test(text))
      ) {
        count++;
      }
    }
    return count;
  }

  function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function isElementVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  async function fetchPdfDirect(url, hintName = "") {
    if (!url) return null;
    try {
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 100 || buf.byteLength > 25_000_000) return null;
      const header = new Uint8Array(buf.slice(0, 4));
      const isPdf = header[0] === 0x25 && header[1] === 0x50 && header[2] === 0x44 && header[3] === 0x46;
      if (!isPdf) return null;

      let fileName = hintName || "";
      const disp = res.headers.get("content-disposition") || "";
      const m = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/i.exec(disp);
      if (m && m[1]) {
        fileName = m[1].replace(/['"]/g, "").trim();
        try { fileName = decodeURIComponent(fileName); } catch {}
        fileName = fileName.replace(/^utf-8'[^']*'/i, "").replace(/^utf-8''/i, "").trim();
      }
      if (!fileName || !/\.pdf$/i.test(fileName)) {
        fileName = "SMV_Claude_Itinerary.pdf";
      }
      return {
        pdfBase64: arrayBufferToBase64(buf),
        pdfFileName: fileName,
      };
    } catch {
      return null;
    }
  }

  async function triggerDownloadButtonCapture() {
    const prevTime = latestCapturedPdf?.capturedAt || 0;

    // Step 1: Prioritize visible "Download as PDF" or explicit Download buttons/links
    const allButtons = Array.from(
      document.querySelectorAll(
        'button, [role="button"], a[download], a[href*="/files/"], a[href*="download-file"], a[href$=".pdf"]'
      )
    )
      .filter((b) => b.id !== "smv-bridge-send-btn" && isElementVisible(b))
      .reverse();

    allButtons.sort((a, b) => {
      const aScore = /download\s+as\s+pdf/i.test(a.textContent || "") ? 0 : 1;
      const bScore = /download\s+as\s+pdf/i.test(b.textContent || "") ? 0 : 1;
      return aScore - bScore;
    });

    for (const btn of allButtons) {
      const aria = (btn.getAttribute("aria-label") || "").trim();
      const testId = (btn.getAttribute("data-testid") || "").trim();
      const title = (btn.getAttribute("title") || "").trim();
      const txt = (btn.textContent || "").trim();
      const href = btn.tagName === "A" ? btn.getAttribute("href") || "" : "";
      if (
        /download/i.test(aria) ||
        /download/i.test(testId) ||
        /download/i.test(title) ||
        (/download/i.test(txt) && txt.length < 50) ||
        /wiggle\/download-file|\/files\/|\.pdf/i.test(href)
      ) {
        if (btn.href) {
          const direct = await fetchPdfDirect(btn.href, btn.getAttribute("download") || "");
          if (direct) return direct;
        }
        btn.click();
        for (let i = 0; i < 15; i++) {
          await new Promise((r) => setTimeout(r, 200));
          if (latestCapturedPdf && latestCapturedPdf.capturedAt > prevTime) {
            return {
              pdfBase64: latestCapturedPdf.pdfBase64,
              pdfFileName: latestCapturedPdf.pdfFileName,
            };
          }
        }
      }
    }

    // Step 2: Click the newest clickable "Document · PDF" / *.pdf artifact card to open it, then download
    const cards = Array.from(
      document.querySelectorAll('button, [role="button"], [data-testid*="artifact"], a[href]')
    ).reverse();
    for (const card of cards) {
      const text = (card.textContent || "").trim();
      if (
        text.length > 0 &&
        text.length < 600 &&
        (/Document\s*[·•]\s*PDF/i.test(text) || /\b[A-Za-z0-9 _.-]+\.pdf\b/i.test(text))
      ) {
        const clickable = card.closest('button, [role="button"], a[href]') || card;
        clickable.click();
        await new Promise((r) => setTimeout(r, 1200));
        if (latestCapturedPdf && latestCapturedPdf.capturedAt > prevTime) {
          return {
            pdfBase64: latestCapturedPdf.pdfBase64,
            pdfFileName: latestCapturedPdf.pdfFileName,
          };
        }
        // Re-scan newly revealed PDF URLs after opening the card
        for (const cand of collectPdfUrls()) {
          const direct = await fetchPdfDirect(cand.url, cand.name);
          if (direct) return direct;
        }
        const dlBtn = Array.from(
          document.querySelectorAll('button, [role="button"], a[download], a[href]')
        )
          .filter((b) => b.id !== "smv-bridge-send-btn" && isElementVisible(b))
          .reverse()
          .find((b) => {
            const combined = `${b.getAttribute("aria-label") || ""} ${b.getAttribute("data-testid") || ""} ${b.getAttribute("title") || ""} ${b.textContent || ""}`;
            return /download/i.test(combined) && (b.textContent || "").trim().length < 50;
          });
        if (dlBtn) {
          if (dlBtn.href) {
            const direct = await fetchPdfDirect(dlBtn.href, dlBtn.getAttribute("download") || "");
            if (direct) return direct;
          }
          dlBtn.click();
          for (let i = 0; i < 30; i++) {
            await new Promise((r) => setTimeout(r, 200));
            if (latestCapturedPdf && latestCapturedPdf.capturedAt > prevTime) {
              return {
                pdfBase64: latestCapturedPdf.pdfBase64,
                pdfFileName: latestCapturedPdf.pdfFileName,
              };
            }
          }
        }
        break;
      }
    }
    return null;
  }

  async function tryFetchGeneratedPdf(allowButtonTrigger = true) {
    // 1. Check already-captured Blob from MAIN-world hook
    if (latestCapturedPdf?.pdfBase64) {
      return {
        pdfBase64: latestCapturedPdf.pdfBase64,
        pdfFileName: latestCapturedPdf.pdfFileName,
      };
    }

    // 2. Try direct URL / performance resource entries
    const candidates = collectPdfUrls();
    for (const cand of candidates) {
      try {
        const res = await fetch(cand.url, { credentials: "include" });
        if (!res.ok) continue;
        const buf = await res.arrayBuffer();
        if (buf.byteLength < 100 || buf.byteLength > 25_000_000) continue;

        const header = new Uint8Array(buf.slice(0, 4));
        const isPdf = header[0] === 0x25 && header[1] === 0x50 && header[2] === 0x44 && header[3] === 0x46;
        if (!isPdf) continue;

        let fileName = cand.name || "";
        const disp = res.headers.get("content-disposition") || "";
        const m = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/i.exec(disp);
        if (m && m[1]) {
          fileName = m[1].replace(/['"]/g, "").trim();
          try { fileName = decodeURIComponent(fileName); } catch {}
          fileName = fileName.replace(/^utf-8'[^']*'/i, "").replace(/^utf-8''/i, "").trim();
        }
        if (!fileName || !/\.pdf$/i.test(fileName)) {
          fileName = "SMV_Claude_Itinerary.pdf";
        }

        return {
          pdfBase64: arrayBufferToBase64(buf),
          pdfFileName: fileName,
        };
      } catch {}
    }

    // 3. Trigger download button once if allowed so claude-main-hook.js intercepts the Blob
    if (allowButtonTrigger) {
      return await triggerDownloadButtonCapture();
    }
    return null;
  }

  async function extractAndSend(taskId) {
    const rawText = extractAssistantText();
    let pdfPayload = await tryFetchGeneratedPdf(true);

    // Retry up to 3 times if Claude's PDF artifact/download took a few extra seconds to mount
    for (let attempt = 0; !pdfPayload && attempt < 3; attempt++) {
      await new Promise((r) => setTimeout(r, 4000));
      pdfPayload = await tryFetchGeneratedPdf(true);
    }

    // Guardrail: never convert Claude's internal advisor cost/note summary into a fake client PDF
    if (!pdfPayload && looksLikeAdvisorNoteOrIntro(rawText)) {
      showBannerNotice(
        "⚠️ Claude finished — click the PDF download in Claude, then click 'Send Latest Output to SMV' below.",
        true
      );
      showFloatingButton(taskId);
      return;
    }

    chrome.runtime.sendMessage(
      {
        type: "CLAUDE_OUTPUT_READY",
        taskId: currentTaskId || taskId,
        rawText: rawText || "",
        pdfBase64: pdfPayload?.pdfBase64 || null,
        pdfFileName: pdfPayload?.pdfFileName || null,
        sourceUrl: window.location.href,
      },
      () => {
        if (chrome.runtime.lastError) {
          console.warn("[SMV Bridge] sendMessage error:", chrome.runtime.lastError.message);
        }
      }
    );
    if (pdfPayload) {
      showBannerNotice(`✅ Auto-synced ${pdfPayload.pdfFileName} to SMV & attached to trip!`, false);
      setFloatingButtonLabel(`✅ Auto-Synced (${pdfPayload.pdfFileName})`);
    } else {
      setFloatingButtonLabel("✅ Synced text to SMV");
    }
    setTimeout(() => {
      setFloatingButtonLabel("✈️ Send Latest Output to SMV & Attach PDF →");
    }, 5000);
  }

  let lastBtnLabel = "";
  function setFloatingButtonLabel(text) {
    if (!floatingBtn || lastBtnLabel === text) return;
    lastBtnLabel = text;
    floatingBtn.textContent = text;
  }

  // ── 5. Floating "Send Latest Output to SMV & Attach PDF →" button ────────
  function showFloatingButton(taskId) {
    if (floatingBtn) floatingBtn.remove();
    lastBtnLabel = "";

    floatingBtn = document.createElement("button");
    floatingBtn.id = "smv-bridge-send-btn";
    floatingBtn.textContent = "✈️ Send Latest Output to SMV & Attach PDF →";
    Object.assign(floatingBtn.style, {
      position: "fixed",
      bottom: "24px",
      right: "24px",
      zIndex: "999999",
      display: "flex",
      alignItems: "center",
      gap: "8px",
      padding: "10px 18px",
      borderRadius: "12px",
      background: "#F5951C",
      color: "#0F172A",
      border: "none",
      cursor: "pointer",
      boxShadow: "0 4px 24px rgba(245,149,28,0.4)",
      fontFamily: "system-ui, sans-serif",
      fontWeight: "700",
      fontSize: "12px",
      letterSpacing: "0.03em",
    });

    floatingBtn.addEventListener("click", async () => {
      floatingBtn.innerHTML = `<span>⏳ Capturing Claude PDF & syncing to SMV…</span>`;
      const rawText = extractAssistantText();
      const pdfPayload = await tryFetchGeneratedPdf(true);

      if (pdfPayload || !looksLikeAdvisorNoteOrIntro(rawText)) {
        chrome.runtime.sendMessage({
          type: "CLAUDE_OUTPUT_READY",
          taskId: currentTaskId || taskId,
          rawText: rawText || "",
          pdfBase64: pdfPayload?.pdfBase64 || null,
          pdfFileName: pdfPayload?.pdfFileName || null,
          sourceUrl: window.location.href,
        });
        floatingBtn.innerHTML = pdfPayload
          ? `<span>✅ Synced Claude PDF (${pdfPayload.pdfFileName}) to SMV!</span>`
          : `<span>✅ Sent itinerary text! Generating PDF in SMV…</span>`;
      } else {
        floatingBtn.innerHTML = `<span>⚠️ Click Claude's PDF download first, then click here</span>`;
      }
      setTimeout(() => {
        if (floatingBtn) {
          floatingBtn.innerHTML = `
            <span style="font-size:16px">✈️</span>
            <span style="font-weight:700;font-size:12px;letter-spacing:0.04em">Send Latest Output to SMV & Attach PDF →</span>
          `;
        }
      }, 4500);
    });

    document.body.appendChild(floatingBtn);
  }

  // ── Utility: wait for a DOM element to appear ────────────────────────────
  function waitForElement(selector, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      const el = document.querySelector(selector);
      if (el) return resolve(el);

      const obs = new MutationObserver(() => {
        const found = document.querySelector(selector);
        if (found) {
          obs.disconnect();
          resolve(found);
        }
      });
      obs.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => {
        obs.disconnect();
        reject(new Error(`Timeout waiting for ${selector}`));
      }, timeoutMs);
    });
  }
})();
