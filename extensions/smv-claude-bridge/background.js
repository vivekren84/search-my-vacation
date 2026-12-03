/**
 * SMV Claude Bridge — background.js (Service Worker)
 * R1.5.6.1 M2 — EPIC 2
 *
 * Orchestrates the full handshake:
 *   1. Receives SMV_LAUNCH_CLAUDE_TASK from smv-content.js
 *   2. Opens / focuses claude.ai tab at the given project URL
 *   3. Sends INJECT_PROMPT to claude-content.js once tab is ready
 *   4. Receives CLAUDE_OUTPUT_READY from claude-content.js
 *   5. Forwards SMV_CLAUDE_OUTPUT_READY back to the originating SMV tab
 *      (retaining task metadata so floating button re-syncs after edits also work)
 */

// In-flight / completed task map: taskId -> { taskId, tripId, tripCode, prompt, projectUrl, smvTabId }
const activeTasks = new Map();

function getStorageArea() {
  return chrome.storage?.session || chrome.storage?.local;
}

function saveTask(task) {
  activeTasks.set(task.taskId, task);
  const storage = getStorageArea();
  if (storage) {
    storage.set({ [`smv_task_${task.taskId}`]: task }).catch(() => {});
  }
}

function loadTask(taskId, callback) {
  const mem = activeTasks.get(taskId);
  if (mem) {
    callback(mem);
    return;
  }
  const storage = getStorageArea();
  if (!storage) {
    callback(null);
    return;
  }
  storage.get([`smv_task_${taskId}`], (result) => {
    callback(result?.[`smv_task_${taskId}`] || null);
  });
}

// ─── Listener: messages from content scripts ───────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;

  // ── 1. SMV portal wants to run a Claude task ──────────────────────────────
  if (msg.type === "SMV_LAUNCH_CLAUDE_TASK") {
    const { taskId, tripId, tripCode, prompt, projectUrl } = msg;
    const smvTabId = sender.tab?.id;

    if (!smvTabId || !taskId) {
      console.warn("[SMV Bridge] Missing sender tab id or taskId — cannot proceed.");
      sendResponse({ ok: false });
      return;
    }

    const task = { taskId, tripId, tripCode, prompt, projectUrl, smvTabId };
    saveTask(task);

    const targetUrl =
      typeof projectUrl === "string" && projectUrl.startsWith("https://claude.ai")
        ? projectUrl
        : "https://claude.ai";
    openOrFocusClaudeTab(targetUrl, taskId);
    sendResponse({ ok: true });
    return true;
  }

  // ── 2. Claude content script: output is ready ─────────────────────────────
  if (msg.type === "CLAUDE_OUTPUT_READY") {
    const { taskId, rawText, sourceUrl, pdfBase64, pdfFileName } = msg;
    if (!taskId || (!rawText && !pdfBase64)) {
      sendResponse({ ok: false });
      return;
    }

    // Keep task metadata alive so advisor can click floating re-sync button after edits
    loadTask(taskId, (task) => {
      if (task) {
        deliverOutputToSmv(task, rawText, sourceUrl, pdfBase64, pdfFileName);
      } else {
        // Fallback: deliver to any open SMV portal tab
        chrome.tabs.query(
          {
            url: [
              "https://www.searchmyvacation.com/*",
              "https://search-my-vacation-preprod.vercel.app/*",
              "http://localhost:3000/*",
            ],
          },
          (smvTabs) => {
            if (smvTabs && smvTabs.length > 0) {
              deliverOutputToSmv(
                { taskId, tripId: null, tripCode: null, smvTabId: smvTabs[0].id },
                rawText,
                sourceUrl,
                pdfBase64,
                pdfFileName
              );
            }
          }
        );
      }
    });

    sendResponse({ ok: true });
    return true;
  }
});

// ─── Helpers ───────────────────────────────────────────────────────────────

function openOrFocusClaudeTab(url, taskId) {
  chrome.tabs.query({ url: "https://claude.ai/*" }, (existing) => {
    if (existing && existing.length > 0) {
      const claudeTab = existing[0];
      const alreadyAtUrl = claudeTab.url === url && claudeTab.status === "complete";
      chrome.tabs.update(claudeTab.id, { active: true, url }, () => {
        if (alreadyAtUrl) {
          setTimeout(() => injectPromptToClaudeTab(claudeTab.id, taskId), 600);
        } else {
          waitForTabReady(claudeTab.id, taskId);
        }
      });
    } else {
      chrome.tabs.create({ url, active: true }, (newTab) => {
        if (newTab?.id) {
          waitForTabReady(newTab.id, taskId);
        }
      });
    }
  });
}

function waitForTabReady(tabId, taskId) {
  let done = false;

  const fallbackTimer = setTimeout(() => {
    if (!done) {
      done = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      injectPromptToClaudeTab(tabId, taskId);
    }
  }, 12000);

  function onUpdated(id, info) {
    if (id === tabId && info.status === "complete" && !done) {
      done = true;
      clearTimeout(fallbackTimer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      // Give React / ProseMirror time to mount
      setTimeout(() => injectPromptToClaudeTab(tabId, taskId), 1800);
    }
  }

  chrome.tabs.onUpdated.addListener(onUpdated);
}

function injectPromptToClaudeTab(tabId, taskId, attempt = 0) {
  loadTask(taskId, (task) => {
    if (!task) return;
    chrome.tabs.sendMessage(
      tabId,
      {
        type: "INJECT_PROMPT",
        taskId,
        prompt: task.prompt,
      },
      () => {
        if (chrome.runtime.lastError && attempt < 2) {
          // Content script may still be initializing; try once via scripting or delay retry
          if (attempt === 0 && chrome.scripting?.executeScript) {
            chrome.scripting
              .executeScript({ target: { tabId }, files: ["claude-content.js"] })
              .catch(() => {});
          }
          setTimeout(() => injectPromptToClaudeTab(tabId, taskId, attempt + 1), 1200);
        }
      }
    );
  });
}

function deliverOutputToSmv(task, rawText, sourceUrl, pdfBase64, pdfFileName) {
  const { smvTabId, tripId, tripCode, taskId } = task;
  chrome.tabs.sendMessage(
    smvTabId,
    {
      type: "SMV_CLAUDE_OUTPUT_READY",
      taskId,
      tripId: tripId || null,
      tripCode: tripCode || null,
      sourceUrl: sourceUrl || null,
      rawText: rawText || "",
      pdfBase64: pdfBase64 || null,
      pdfFileName: pdfFileName || null,
    },
    () => {
      if (chrome.runtime.lastError) {
        console.warn("[SMV Bridge] deliverOutput error:", chrome.runtime.lastError.message);
      }
    }
  );
}
