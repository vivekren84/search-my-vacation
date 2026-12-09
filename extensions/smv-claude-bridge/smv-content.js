/**
 * SMV Claude Bridge — smv-content.js
 * Runs on: searchmyvacation.com | search-my-vacation-preprod.vercel.app | localhost:3000
 * R1.5.6.1 M2 — EPIC 2
 *
 * Acts as the bridge between the SMV page (window.postMessage) and the
 * background service worker (chrome.runtime.sendMessage).
 */

(function () {
  "use strict";

  if (window.__SMV_CLAUDE_SMV_CONTENT_LOADED__) return;
  window.__SMV_CLAUDE_SMV_CONTENT_LOADED__ = true;

  const deliveredTaskIds = new Set();

  function safeSendRuntimeMessage(payload) {
    try {
      if (typeof chrome === "undefined" || !chrome.runtime?.id) return;
      chrome.runtime.sendMessage(payload, () => {
        if (chrome.runtime.lastError) {
          // Ignore transient disconnect / reload errors
        }
      });
    } catch {
      // Extension context invalidated after reload — page refresh re-attaches cleanly
    }
  }

  // ── 1. Announce presence: respond to SMV_BRIDGE_PING from the page ────────
  //    The page posts SMV_BRIDGE_PING on mount; we reply with PONG immediately
  //    AND whenever a PING arrives (handles SPA re-mounts).
  function handlePageMessage(event) {
    if (event.source !== window || !event.data || typeof event.data !== "object") return;

    if (event.data.type === "SMV_BRIDGE_PING") {
      if (typeof chrome === "undefined" || !chrome.runtime?.id) return;
      window.postMessage({ type: "SMV_BRIDGE_PONG", version: "1.0.1" }, "*");
      safeSendRuntimeMessage({ type: "SMV_FLUSH_PENDING_OUTPUT" });
    }

    if (event.data.type === "SMV_LAUNCH_CLAUDE_TASK") {
      // Relay to background service worker
      safeSendRuntimeMessage({
        type: "SMV_LAUNCH_CLAUDE_TASK",
        taskId: event.data.taskId,
        tripId: event.data.tripId || null,
        tripCode: event.data.tripCode || null,
        clientName: event.data.clientName || null,
        clientMobile: event.data.clientMobile || null,
        clientType: event.data.clientType || null,
        destination: event.data.destination || null,
        duration: event.data.duration || null,
        sourceCity: event.data.sourceCity || null,
        planningDetails: event.data.planningDetails || null,
        prompt: event.data.prompt || "",
        projectUrl: event.data.projectUrl || "https://claude.ai",
      });
    }
  }

  window.addEventListener("message", handlePageMessage);

  // ── 2. Send initial PONG in case page loaded before this script ───────────
  //    (the page already posted PING by now on first hydration)
  window.postMessage({ type: "SMV_BRIDGE_PONG", version: "1.0.1" }, "*");

  // ── 3. Receive output from background and relay to page ──────────────────
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || !msg.type) return;
    if (msg.type === "SMV_PROJECT_URL_DISCOVERED" && msg.projectUrl) {
      window.postMessage(
        { type: "SMV_PROJECT_URL_DISCOVERED", projectUrl: msg.projectUrl },
        "*"
      );
    }
    if (msg.type === "SMV_CLAUDE_OUTPUT_READY") {
      if (msg.taskId && deliveredTaskIds.has(msg.taskId)) return;
      if (msg.taskId) deliveredTaskIds.add(msg.taskId);
      window.postMessage(
        {
          type: "SMV_CLAUDE_OUTPUT_READY",
          taskId: msg.taskId || null,
          tripId: msg.tripId || null,
          tripCode: msg.tripCode || null,
          sourceUrl: msg.sourceUrl || null,
          rawText: msg.rawText || "",
          pdfBase64: msg.pdfBase64 || null,
          pdfFileName: msg.pdfFileName || null,
        },
        "*"
      );
      safeSendRuntimeMessage({ type: "SMV_CLAUDE_OUTPUT_ACK" });
    }
  });
})();
