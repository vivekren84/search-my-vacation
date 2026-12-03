/**
 * SMV Claude Bridge — background.js (Service Worker)
 * R1.5.6.1 M2 — EPIC 2
 *
 * Orchestrates the full handshake:
 *   1. Receives SMV_LAUNCH_CLAUDE_TASK from smv-content.js
 *   2. Resolves "Itinerary Generating Template" project URL (or opens /projects to discover it)
 *   3. Sends INJECT_PROMPT to claude-content.js once inside /project/...
 *   4. Receives CLAUDE_OUTPUT_READY (with pdfBase64 + pdfFileName or rawText)
 *   5. Forwards SMV_CLAUDE_OUTPUT_READY back to the originating SMV tab
 */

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

function broadcastDiscoveredProjectUrl(projectUrl) {
  if (!projectUrl || !projectUrl.includes("/project/")) return;
  if (chrome.storage?.local) {
    chrome.storage.local.set({ smv_claude_project_url: projectUrl }).catch(() => {});
  }
  chrome.tabs.query(
    {
      url: [
        "https://www.searchmyvacation.com/*",
        "https://search-my-vacation-preprod.vercel.app/*",
        "http://localhost:3000/*",
      ],
    },
    (smvTabs) => {
      for (const tab of smvTabs || []) {
        if (tab.id) {
          chrome.tabs.sendMessage(
            tab.id,
            { type: "SMV_PROJECT_URL_DISCOVERED", projectUrl },
            () => void chrome.runtime.lastError
          );
        }
      }
    }
  );
}

// ─── Listener: messages from content scripts ───────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;

  // ── 1. SMV portal wants to run a Claude task ──────────────────────────────
  if (msg.type === "SMV_LAUNCH_CLAUDE_TASK") {
    const { taskId, tripId, tripCode, prompt, projectUrl } = msg;
    const smvTabId = sender.tab?.id;

    if (!smvTabId || !taskId) {
      sendResponse({ ok: false });
      return;
    }

    const task = { taskId, tripId, tripCode, prompt, projectUrl, smvTabId };
    saveTask(task);

    const hasExplicitProject =
      typeof projectUrl === "string" && projectUrl.startsWith("https://claude.ai/project/");

    if (hasExplicitProject) {
      openOrFocusClaudeTab(projectUrl, taskId);
    } else if (chrome.storage?.local) {
      chrome.storage.local.get(["smv_claude_project_url"], (res) => {
        const cached = res?.smv_claude_project_url;
        const targetUrl =
          typeof cached === "string" && cached.startsWith("https://claude.ai/project/")
            ? cached
            : "https://claude.ai/projects";
        openOrFocusClaudeTab(targetUrl, taskId);
      });
    } else {
      openOrFocusClaudeTab("https://claude.ai/projects", taskId);
    }

    sendResponse({ ok: true });
    return true;
  }

  // ── 2. Save discovered "Itinerary Generating Template" project URL ────────
  if (msg.type === "SAVE_PROJECT_URL" && msg.projectUrl) {
    broadcastDiscoveredProjectUrl(msg.projectUrl);
    sendResponse({ ok: true });
    return true;
  }

  // ── 3. Navigate Claude tab into /project/... or /projects and resume task ─
  if (msg.type === "NAVIGATE_AND_RESUME_TASK" && msg.url && msg.taskId) {
    const tabId = sender.tab?.id;
    if (tabId) {
      chrome.tabs.update(tabId, { active: true, url: msg.url }, () => {
        waitForTabReady(tabId, msg.taskId);
      });
    }
    sendResponse({ ok: true });
    return true;
  }

  // ── 4. Claude content script: output / PDF is ready ───────────────────────
  if (msg.type === "CLAUDE_OUTPUT_READY") {
    const { taskId, rawText, sourceUrl, pdfBase64, pdfFileName } = msg;
    if (!taskId || (!rawText && !pdfBase64)) {
      sendResponse({ ok: false });
      return;
    }

    loadTask(taskId, (task) => {
      if (task) {
        deliverOutputToSmv(task, rawText, sourceUrl, pdfBase64, pdfFileName);
      } else {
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
