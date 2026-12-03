/**
 * SMV Claude Bridge — claude-content.js
 * Runs on: https://claude.ai/*
 * R1.5.6.1 M2 — EPIC 2
 *
 * Receives INJECT_PROMPT from background, injects the prompt text into
 * Claude's ProseMirror editor, clicks Send, waits for streaming to finish,
 * extracts the final assistant response, and sends CLAUDE_OUTPUT_READY back.
 *
 * Also renders a floating "Send Latest Output to SMV & Attach PDF →" button
 * inside claude.ai so advisors can re-sync after follow-up edits.
 */

(function () {
  "use strict";

  if (window.__SMV_CLAUDE_BRIDGE_LOADED__) return;
  window.__SMV_CLAUDE_BRIDGE_LOADED__ = true;

  let currentTaskId = null;
  let floatingBtn = null;
  let activeObserver = null;
  let activeTimeoutHandle = null;
  let activeStableTimer = null;

  // ── 1. Listen for INJECT_PROMPT from background ───────────────────────────
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== "INJECT_PROMPT") return;
    currentTaskId = msg.taskId;
    injectPromptWhenReady(msg.prompt, msg.taskId);
    sendResponse({ ok: true });
    return true;
  });

  // ── 2. Inject prompt into Claude editor ──────────────────────────────────
  function injectPromptWhenReady(prompt, taskId) {
    const baselineText = extractAssistantText();
    const baselineCount = countAssistantNodes();

    waitForElement(
      'div[contenteditable="true"].ProseMirror, div[contenteditable="true"][data-placeholder], div[contenteditable="true"]',
      10000
    )
      .then((editor) => {
        injectText(editor, prompt);
        setTimeout(() => {
          clickSend();
          waitForStreamingComplete(taskId, baselineText, baselineCount);
        }, 650);
      })
      .catch(() => {
        console.warn("[SMV Bridge] Claude editor not found within 10s.");
      });
  }

  function injectText(editor, text) {
    editor.focus();

    // Ensure selection is inside the editor so execCommand targets ProseMirror cleanly
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.selectNodeContents(editor);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    const inserted = document.execCommand("insertText", false, text);

    // Fallback: populate ProseMirror paragraph nodes directly & emit InputEvent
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

  // ── 3. Wait for streaming to finish ──────────────────────────────────────
  function waitForStreamingComplete(taskId, baselineText, baselineCount) {
    if (activeObserver) activeObserver.disconnect();
    clearTimeout(activeTimeoutHandle);
    clearTimeout(activeStableTimer);

    let lastText = baselineText;
    let sawNewOrStreaming = false;
    let finished = false;
    const TIMEOUT = 5 * 60 * 1000; // 5 minutes max
    const STABLE_MS = 2000;

    function complete() {
      if (finished) return;
      finished = true;
      clearTimeout(activeTimeoutHandle);
      clearTimeout(activeStableTimer);
      if (activeObserver) activeObserver.disconnect();
      extractAndSend(taskId);
    }

    activeTimeoutHandle = setTimeout(complete, TIMEOUT);

    function evaluate() {
      if (finished) return;
      const stopBtn = document.querySelector(
        'button[aria-label*="Stop"], button[data-testid="stop-button"]'
      );
      const currentText = extractAssistantText();
      const currentCount = countAssistantNodes();

      if (stopBtn || currentCount > baselineCount || (currentText && currentText !== baselineText)) {
        sawNewOrStreaming = true;
      }

      if (!sawNewOrStreaming) return;

      if (!stopBtn && currentText) {
        if (currentText !== lastText || !activeStableTimer) {
          lastText = currentText;
          clearTimeout(activeStableTimer);
          activeStableTimer = setTimeout(complete, STABLE_MS);
        }
      } else if (stopBtn) {
        // Still streaming — reset stable timer
        clearTimeout(activeStableTimer);
        activeStableTimer = null;
      }
    }

    activeObserver = new MutationObserver(evaluate);
    activeObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  // ── 4. Extract the last assistant message ─────────────────────────────────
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
    for (const sel of ASSISTANT_SELECTORS) {
      const nodes = document.querySelectorAll(sel);
      if (nodes.length > 0) {
        const last = nodes[nodes.length - 1];
        const text = last.innerText?.trim();
        if (text && text.length > 80) return text;
      }
    }
    return "";
  }

  function extractAndSend(taskId) {
    const rawText = extractAssistantText();
    if (!rawText) {
      console.warn("[SMV Bridge] Could not extract assistant output.");
      return;
    }
    chrome.runtime.sendMessage(
      {
        type: "CLAUDE_OUTPUT_READY",
        taskId: currentTaskId || taskId,
        rawText,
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

    floatingBtn.addEventListener("click", () => {
      const rawText = extractAssistantText();
      if (rawText) {
        chrome.runtime.sendMessage({
          type: "CLAUDE_OUTPUT_READY",
          taskId: currentTaskId || taskId,
          rawText,
          sourceUrl: window.location.href,
        });
        floatingBtn.innerHTML = `<span>✅ Sent! Generating PDF in SMV…</span>`;
        setTimeout(() => {
          if (floatingBtn) {
            floatingBtn.innerHTML = `
              <span style="font-size:16px">✈️</span>
              <span style="font-weight:700;font-size:12px;letter-spacing:0.04em">Send Latest Output to SMV & Attach PDF →</span>
            `;
          }
        }, 4000);
      }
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
