/**
 * SMV Claude Bridge — claude-content.js
 * Runs on: https://claude.ai/*
 * R1.5.6.1 M2 — EPIC 2
 *
 * Ensures new chats launch inside the "Itinerary Generating Template" project,
 * injects the brief into ProseMirror, submits it, waits for tool/PDF generation
 * to complete, extracts the generated PDF binary (if present) and assistant/
 * artifact text, and relays CLAUDE_OUTPUT_READY back to SMV.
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

  // ── 1. Listen for INJECT_PROMPT from background ───────────────────────────
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== "INJECT_PROMPT") return;
    currentTaskId = msg.taskId;
    void handleInjectPrompt(msg.prompt, msg.taskId);
    sendResponse({ ok: true });
    return true;
  });

  // ── 2. Ensure we're inside "Itinerary Generating Template" project ────────
  function findTemplateProjectLink() {
    const projectLinks = Array.from(document.querySelectorAll('a[href*="/project/"]'));
    for (const a of projectLinks) {
      const label = (a.textContent || a.getAttribute("aria-label") || "").trim();
      if (TARGET_PROJECT_REGEX.test(label) && a.href) {
        return a.href;
      }
    }
    return null;
  }

  async function waitForTemplateProjectLink(timeoutMs = 4500) {
    const immediate = findTemplateProjectLink();
    if (immediate) return immediate;

    return new Promise((resolve) => {
      const obs = new MutationObserver(() => {
        const found = findTemplateProjectLink();
        if (found) {
          obs.disconnect();
          resolve(found);
        }
      });
      obs.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => {
        obs.disconnect();
        resolve(findTemplateProjectLink());
      }, timeoutMs);
    });
  }

  async function handleInjectPrompt(prompt, taskId) {
    const path = window.location.pathname || "";
    const inProjectLanding = /^\/project\/[^/]+/.test(path);

    if (!inProjectLanding) {
      const foundProjectUrl = await waitForTemplateProjectLink(path === "/projects" ? 5000 : 1800);
      if (foundProjectUrl) {
        chrome.runtime.sendMessage({ type: "SAVE_PROJECT_URL", projectUrl: foundProjectUrl });
        chrome.runtime.sendMessage({
          type: "NAVIGATE_AND_RESUME_TASK",
          url: foundProjectUrl,
          taskId,
        });
        return;
      }
      if (path !== "/projects") {
        chrome.runtime.sendMessage({
          type: "NAVIGATE_AND_RESUME_TASK",
          url: "https://claude.ai/projects",
          taskId,
        });
        return;
      }
    } else {
      // Save current project URL if its title matches "Itinerary Generating Template"
      const heading = document.body?.innerText?.slice(0, 1200) || "";
      if (TARGET_PROJECT_REGEX.test(heading)) {
        chrome.runtime.sendMessage({ type: "SAVE_PROJECT_URL", projectUrl: window.location.href });
      }
    }

    injectPromptWhenReady(prompt, taskId);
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
  function waitForStreamingComplete(taskId, baselineText, baselineCount, baselinePdfCount) {
    if (activeObserver) activeObserver.disconnect();
    clearTimeout(activeTimeoutHandle);
    clearTimeout(activeStableTimer);

    let lastText = baselineText;
    let sawNewOrStreaming = false;
    let finished = false;
    let settledAt = 0;
    const TIMEOUT = 6 * 60 * 1000; // 6 minutes max
    const STABLE_MS = 2500;
    const SHORT_INTRO_PDF_GRACE_MS = 120000; // Wait up to 2 min for ReportLab PDF creation

    function complete() {
      if (finished) return;
      finished = true;
      clearTimeout(activeTimeoutHandle);
      clearTimeout(activeStableTimer);
      if (activeObserver) activeObserver.disconnect();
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
      const hasNewPdf = pdfCount > baselinePdfCount;

      if (isBusy || currentCount > baselineCount || hasNewPdf || (currentText && currentText !== baselineText)) {
        sawNewOrStreaming = true;
      }

      if (!sawNewOrStreaming) return;

      if (!isBusy && (currentText || hasNewPdf)) {
        if (!settledAt) settledAt = Date.now();
        // If Claude only printed a short intro ("I'll build...") without a PDF yet,
        // wait up to 2 minutes for the downloadable PDF card to mount.
        const looksLikeShortIntro = currentText.length < 500 && !hasNewPdf;
        if (looksLikeShortIntro && Date.now() - settledAt < SHORT_INTRO_PDF_GRACE_MS) {
          clearTimeout(activeStableTimer);
          activeStableTimer = setTimeout(evaluate, 1500);
          return;
        }

        if (currentText !== lastText || hasNewPdf || !activeStableTimer) {
          lastText = currentText;
          clearTimeout(activeStableTimer);
          activeStableTimer = setTimeout(complete, STABLE_MS);
        }
      } else if (isBusy) {
        settledAt = 0;
        clearTimeout(activeStableTimer);
        activeStableTimer = null;
      }
    }

    activeObserver = new MutationObserver(evaluate);
    activeObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
    showFloatingButton(taskId);
  }

  // ── 4. Extract generated PDF (if present) + assistant/artifact text ──────
  const ASSISTANT_SELECTORS = [
    ".message-content.assistant .prose",
    "[data-testid='message-content'] .prose",
    "[data-is-streaming] .prose",
    ".font-claude-response",
    ".prose",
  ];

  function countAssistantNodes() {
    for (const sel of ASSISTANT_SELECTORS) {
      const nodes = document.querySelectorAll(sel);
      if (nodes.length > 0) return nodes.length;
    }
    return 0;
  }

  function extractAssistantText() {
    const artifactNodes = document.querySelectorAll(
      '[data-testid*="artifact"] .prose, [class*="artifact"] .prose, [data-testid="artifact-content"]'
    );
    if (artifactNodes.length > 0) {
      const artText = artifactNodes[artifactNodes.length - 1].innerText?.trim();
      if (artText && artText.length > 300) return artText;
    }

    for (const sel of ASSISTANT_SELECTORS) {
      const nodes = document.querySelectorAll(sel);
      if (nodes.length > 0) {
        const last = nodes[nodes.length - 1];
        const text = last.innerText?.trim();
        if (text && text.length > 60) return text;
      }
    }
    return "";
  }

  function collectPdfUrls() {
    const urls = [];
    const seen = new Set();

    function addCandidate(url, name) {
      if (!url || seen.has(url)) return;
      seen.add(url);
      urls.push({ url, name: name || "" });
    }

    // 1. All <a> tags whose href, download, text, aria-label or title points to a PDF or Claude file endpoint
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

    // 2. Embedded PDF viewers (iframe / embed / object)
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

    // 3. Same-origin Claude API file/download resource entries observed by browser
    if (typeof performance !== "undefined" && performance.getEntriesByType) {
      const resEntries = performance.getEntriesByType("resource").slice().reverse();
      for (const entry of resEntries) {
        const u = entry.name || "";
        if (
          u.startsWith("https://claude.ai/api/") &&
          /download-file|\/files\/|\.pdf/i.test(u)
        ) {
          addCandidate(u, "");
        }
      }
    }

    return urls;
  }

  function countPdfCandidates() {
    return collectPdfUrls().length;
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

  async function tryFetchGeneratedPdf() {
    const candidates = collectPdfUrls();
    for (const cand of candidates) {
      try {
        const res = await fetch(cand.url, { credentials: "include" });
        if (!res.ok) continue;
        const buf = await res.arrayBuffer();
        if (buf.byteLength < 100 || buf.byteLength > 4_000_000) continue;

        const header = new Uint8Array(buf.slice(0, 4));
        const isPdf = header[0] === 0x25 && header[1] === 0x50 && header[2] === 0x44 && header[3] === 0x46;
        if (!isPdf) continue;

        let fileName = cand.name || "";
        const disp = res.headers.get("content-disposition") || "";
        const m = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/i.exec(disp);
        if (m && m[1]) {
          fileName = m[1].replace(/['"]/g, "").trim();
        }
        if (!fileName || !/\.pdf$/i.test(fileName)) {
          fileName = "SMV_Claude_Itinerary.pdf";
        }

        return {
          pdfBase64: arrayBufferToBase64(buf),
          pdfFileName: fileName,
        };
      } catch {
        // Try next candidate
      }
    }
    return null;
  }

  async function extractAndSend(taskId) {
    const rawText = extractAssistantText();
    const pdfPayload = await tryFetchGeneratedPdf();

    if (!rawText && !pdfPayload) {
      console.warn("[SMV Bridge] Could not extract assistant output or PDF.");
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
    showFloatingButton(taskId);
  }

  // ── 5. Floating "Send Latest Output to SMV & Attach PDF →" button ────────
  function showFloatingButton(taskId) {
    if (floatingBtn) floatingBtn.remove();

    floatingBtn = document.createElement("button");
    floatingBtn.id = "smv-bridge-send-btn";
    floatingBtn.innerHTML = `
      <span style="font-size:16px">✈️</span>
      <span style="font-weight:700;font-size:12px;letter-spacing:0.04em">Send Latest Output to SMV & Attach PDF →</span>
    `;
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
    });

    floatingBtn.addEventListener("click", async () => {
      floatingBtn.innerHTML = `<span>⏳ Reading Claude PDF & syncing to SMV…</span>`;
      const rawText = extractAssistantText();
      const pdfPayload = await tryFetchGeneratedPdf();
      if (pdfPayload || rawText.length >= 250) {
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
        floatingBtn.innerHTML = `<span>⚠️ Claude PDF not ready yet — wait for file link & retry</span>`;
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
