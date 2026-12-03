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

  // ── 1. Announce presence: respond to SMV_BRIDGE_PING from the page ────────
  //    The page posts SMV_BRIDGE_PING on mount; we reply with PONG immediately
  //    AND whenever a PING arrives (handles SPA re-mounts).
  function handlePageMessage(event) {
    if (event.source !== window || !event.data || typeof event.data !== "object") return;

    if (event.data.type === "SMV_BRIDGE_PING") {
      window.postMessage({ type: "SMV_BRIDGE_PONG", version: "1.0.0" }, "*");
    }

    if (event.data.type === "SMV_LAUNCH_CLAUDE_TASK") {
      // Relay to background service worker
      chrome.runtime.sendMessage(
        {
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
        },
        () => {
          // ignore response — background handles everything
          if (chrome.runtime.lastError) {
            console.warn("[SMV Bridge] sendMessage error:", chrome.runtime.lastError.message);
          }
        }
      );
    }
  }

  window.addEventListener("message", handlePageMessage);

  // ── 2. Send initial PONG in case page loaded before this script ───────────
  //    (the page already posted PING by now on first hydration)
  window.postMessage({ type: "SMV_BRIDGE_PONG", version: "1.0.0" }, "*");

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
    }
  });
})();
