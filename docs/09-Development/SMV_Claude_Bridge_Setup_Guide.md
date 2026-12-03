# SMV Claude Bridge — Team Installation & Setup Guide

**Version:** 1.0.0 (`Release 1.5.6.1`)  
**Audience:** Search My Vacation Advisors & Staff (`desk_user`, `privilege_user`, `administrator`, `super_admin`)  
**Cost:** **$0.00** additional Anthropic API cost (uses your signed-in `claude.ai` Project `Itinerary Generating Template`).

---

## 1. Before You Begin
1. Sign in to **[claude.ai](https://claude.ai)** in the same browser profile you use for the SMV Staff Portal.
2. Confirm your **`Itinerary Generating Template`** project is pinned in the `claude.ai` sidebar (or open it once so it appears in Recents/Projects).
3. Keep the SMV Staff Portal open at `https://www.searchmyvacation.com/portal/dashboard` (or Pre-Prod `https://search-my-vacation-preprod.vercel.app/portal/dashboard`).

---

## 2. Desktop Installation

### Option A: Google Chrome, Microsoft Edge, Brave, Arc, or Opera
1. Download **`extensions/dist/smv-claude-bridge-chromium.zip`** and unzip it into a permanent folder on your computer (for example, `Documents/SMV-Claude-Bridge`).
   - *Do not delete or move this folder after loading, or the browser will unload the extension.*
2. Open your browser's Extensions page:
   - **Chrome / Arc:** `chrome://extensions`
   - **Edge:** `edge://extensions`
   - **Brave:** `brave://extensions`
   - **Opera:** `opera://extensions`
3. Toggle **Developer mode** **ON** (top-right or left sidebar).
4. Click **Load unpacked** and select the unzipped folder containing `manifest.json`.
5. Pin **SMV Claude Bridge** to your toolbar and refresh your SMV Staff Portal tab.
   - You should now see the green badge: **`🟢 Claude Bridge Active (Auto-Run & Auto-Attach) v1.0.0`**.

### Option B: Mozilla Firefox (Desktop v128+)
1. Download **`extensions/dist/smv-claude-bridge-firefox.zip`**.
2. For temporary testing: open `about:debugging#/runtime/this-firefox` → click **Load Temporary Add-on…** → select `smv-claude-bridge-firefox.zip` (or the unzipped `manifest.json`).
3. For permanent install without re-loading on restart: install via signed `.xpi` distribution (Mozilla Add-ons unlisted self-distribution) or Firefox Developer Edition (`xpinstall.signatures.required = false`).

---

## 3. Tablet & iPad Installation

- **iPad (iPadOS) via Orion Browser:**
  1. Install **Orion Browser by Kagi** from the App Store.
  2. Enable **Chrome / Firefox Extensions** in Orion Settings.
  3. Install **`smv-claude-bridge-chromium.zip`** (or **`smv-claude-bridge-firefox.zip`**) from Files.
- **Android Tablets via Firefox for Android:**
  1. Install **Firefox for Android** (v128+).
  2. Use Add-on Manager / Debug mode to load `smv-claude-bridge-firefox.zip`.
- **Optional iPadOS Safari Wrapper (macOS Xcode):**
  - Run `xcrun safari-web-extension-converter extensions/smv-claude-bridge --app-name "SMV Claude Bridge"` to bundle for macOS / iPadOS Safari.

---

## 4. Mobile Phones (iOS / Android) — Automatic Fallback
Mobile phone browsers do not support desktop browser extensions. On mobile devices (or any browser without the extension):
1. Click **Launch Claude Project Pop-Up** in the SMV Portal.
2. Confirm trip details → SMV copies the structured prompt to your clipboard and opens `claude.ai`.
3. Paste & run in Claude, then upload the exported PDF directly under the trip's **Itinerary → Attached Shared / Accepted Itineraries**.

---

## 5. Day-to-Day Advisor Workflow (With Bridge Active)
1. Open **Itinerary & Margin Engine** (or click **Open Itinerary Builder →** from any trip drawer) and click **Launch Claude Project Pop-Up**.
2. Review/select the trip, confirm the **Travel Pacing & Style**, and click **Confirm & Launch Claude Project →**.
3. The extension automatically:
   - Opens `claude.ai` inside your **`Itinerary Generating Template`** project, pastes the brief, and submits it.
   - Watches Claude complete the bespoke 15–18 page PDF artifact.
   - Captures the generated PDF (`Download as PDF` / `Document·PDF`) and sends it straight back to SMV, auto-attaching it to the trip's **Accepted Itinerary** documents and creating a synced persisted itinerary record.
4. If you ask Claude for follow-up revisions in the same chat, click the floating **`Send Latest Output to SMV & Attach PDF →`** button in the bottom-right of `claude.ai` to push the updated PDF back to SMV.

---

## 6. Quick Troubleshooting
- **Portal shows Manual Clipboard Mode after install:** Hard-refresh the SMV Portal tab (`Cmd + Shift + R` / `Ctrl + Shift + R`) so `smv-content.js` injects and responds to `SMV_BRIDGE_PING`.
- **Claude opens a blank chat instead of the project:** Ensure **`Itinerary Generating Template`** is pinned or visible in your `claude.ai` left sidebar, or set its direct project URL in **Confirm Trip Details → Claude Project URL**.
- **Security & Privacy:** The extension only activates on `www.searchmyvacation.com`, `search-my-vacation-preprod.vercel.app`, `localhost:3000`, and `claude.ai`. It never reads any other tabs or websites.
