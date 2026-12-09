/**
 * SMV Claude Bridge — claude-main-hook.js (MAIN world on https://claude.ai/*)
 * Captures generated PDF Blobs / API downloads so the isolated content script
 * can attach Claude's exact generated PDF directly to the SMV trip.
 */
(function () {
  "use strict";
  if (window.__SMV_CLAUDE_MAIN_HOOK__) return;
  window.__SMV_CLAUDE_MAIN_HOOK__ = true;

  function emitPdfBlob(blob, hintName) {
    if (!blob || blob.size < 100 || blob.size > 25_000_000) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      const idx = dataUrl.indexOf(",");
      if (idx === -1) return;
      const base64 = dataUrl.slice(idx + 1);
      // Verify %PDF magic bytes ("JVBERi" in base64)
      if (!base64.startsWith("JVBERi")) return;
      window.postMessage(
        {
          type: "SMV_CLAUDE_PDF_CAPTURED",
          pdfBase64: base64,
          pdfFileName: hintName || "SMV_Claude_Itinerary.pdf",
        },
        window.location.origin
      );
    };
    reader.readAsDataURL(blob);
  }

  // 1. Hook URL.createObjectURL(blob)
  const origCreateObjectURL = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function (obj) {
    const result = origCreateObjectURL(obj);
    try {
      if (obj instanceof Blob && (obj.type === "application/pdf" || obj.size > 5000)) {
        emitPdfBlob(obj, "");
      }
    } catch {}
    return result;
  };

  // 2. Hook window.fetch for PDF downloads from claude.ai API
  const origFetch = window.fetch.bind(window);
  window.fetch = async function (...args) {
    const response = await origFetch(...args);
    try {
      const ct = (response.headers.get("content-type") || "").toLowerCase();
      const url = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
      if (
        ct.includes("application/pdf") ||
        (url && /wiggle\/download-file|\/files\/|\.pdf/i.test(url))
      ) {
        const clone = response.clone();
        clone
          .blob()
          .then((blob) => {
            let name = "";
            const disp = response.headers.get("content-disposition") || "";
            const m = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/i.exec(disp);
            if (m && m[1]) {
              name = m[1].replace(/['"]/g, "").trim();
              try { name = decodeURIComponent(name); } catch {}
              name = name.replace(/^utf-8'[^']*'/i, "").replace(/^utf-8''/i, "").trim();
            }
            if (!name && url) {
              const qp = /[?&]path=([^&]+)/i.exec(url);
              if (qp && qp[1]) {
                const parts = decodeURIComponent(qp[1]).split("/");
                name = parts[parts.length - 1] || "";
              }
            }
            emitPdfBlob(blob, name);
          })
          .catch(() => {});
      }
    } catch {}
    return response;
  };

  // 3. Intercept <a download> or direct PDF link clicks so native downloads are also captured
  async function captureHrefIfPdf(href, downloadAttr) {
    if (!href) return;
    if (
      href.startsWith("blob:") ||
      /wiggle\/download-file|\/files\/|\.pdf(\b|\?|$)/i.test(href) ||
      /\.pdf$/i.test(downloadAttr || "")
    ) {
      try {
        const res = await origFetch(href, { credentials: "include" });
        if (!res.ok) return;
        const blob = await res.blob();
        emitPdfBlob(blob, downloadAttr || "");
      } catch {}
    }
  }

  const origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (...args) {
    try {
      if (this.href && (this.hasAttribute("download") || /wiggle\/download-file|\/files\/|\.pdf/i.test(this.href))) {
        void captureHrefIfPdf(this.href, this.getAttribute("download") || "");
      }
    } catch {}
    return origAnchorClick.apply(this, args);
  };

  document.addEventListener(
    "click",
    (e) => {
      try {
        const anchor = e.target && typeof e.target.closest === "function" ? e.target.closest("a[href]") : null;
        if (anchor && (anchor.hasAttribute("download") || /wiggle\/download-file|\/files\/|\.pdf/i.test(anchor.href))) {
          void captureHrefIfPdf(anchor.href, anchor.getAttribute("download") || "");
        }
      } catch {}
    },
    true
  );
})();
