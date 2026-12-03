# SMV Claude Bridge Extension — README
> R1.5.6.1 M2 · EPIC 2

A private Manifest V3 Chrome/Firefox extension that acts as a zero-API-cost
bridge between the **Search My Vacation portal** and **Claude.ai**.

## What it does

1. The SMV Portal detects the extension via a `SMV_BRIDGE_PING` / `SMV_BRIDGE_PONG` handshake.
2. When you click **"Auto-Run via Bridge Extension →"** in the Itinerary tab, the portal sends `SMV_LAUNCH_CLAUDE_TASK` through the content script to the background service worker.
3. The service worker opens/focuses a `claude.ai` tab (at your saved project URL) and injects the itinerary brief automatically.
4. After Claude finishes streaming, the response is extracted and sent back to the portal.
5. The portal auto-populates the Claude output field and triggers **branded PDF generation + trip auto-attach** — zero manual steps.

A floating **"Send Latest Output to SMV & Attach PDF →"** button (gold, bottom-right) also appears on the Claude tab for manual re-triggers.

## Device / Browser Coverage

| Environment | Status |
|---|---|
| Chrome / Edge / Brave / Arc (desktop) | ✅ Full support (load unpacked) |
| Firefox desktop | ✅ Full support (about:debugging or signed .xpi) |
| iPad — Orion Browser | ✅ Supports Chrome extensions |
| iPad — Firefox for iOS | ✅ Supports some WebExtensions |
| iOS / Android mobile | ❌ Documented limitation — clipboard fallback |

## Installation

### Chrome / Edge / Brave / Arc
1. Navigate to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked** → select this `extensions/smv-claude-bridge/` folder
4. The extension icon (✈️) appears in the toolbar — click to confirm active status

### Firefox
1. Navigate to `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on…** → select `manifest.json` inside this folder
3. For permanent install: sign the extension via `web-ext sign` with an AMO account

### iPad (Orion Browser)
1. Install Orion Browser from the App Store
2. Enable extension support in Orion settings
3. Sideload this extension as a `.crx` or via developer mode

## Files

| File | Purpose |
|---|---|
| `manifest.json` | Extension manifest (MV3) |
| `background.js` | Service worker — orchestrates the full handshake |
| `smv-content.js` | Content script on SMV origins — page ↔ background relay |
| `claude-content.js` | Content script on claude.ai — prompt injection + output extraction |
| `popup.html` / `popup.js` | Extension popup — shows active/inactive status |

## Packaging (M4)

```bash
# From repo root
npm run build:extension
# Produces:
#   dist/smv-claude-bridge-chromium.zip
#   dist/smv-claude-bridge-firefox.zip
```

---
**SMV Internal Tool — Not published to Chrome Web Store or Firefox Add-ons.**
