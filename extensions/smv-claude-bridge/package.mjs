#!/usr/bin/env node
/**
 * Builds clean, warning-free distribution bundles for SMV Claude Bridge:
 *  - extensions/dist/smv-claude-bridge-chromium.zip (Chrome, Edge, Brave, Arc, Opera)
 *  - extensions/dist/smv-claude-bridge-firefox.zip  (Firefox Desktop >=128 & Firefox Android)
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, "..", "dist");
const tmpRoot = path.join(distDir, ".staging");

const RUNTIME_FILES = [
  "background.js",
  "smv-content.js",
  "claude-main-hook.js",
  "claude-content.js",
  "popup.html",
  "popup.js",
  "README.md",
];

function resetDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function buildTarget(targetName, transformManifest) {
  const stageDir = path.join(tmpRoot, targetName);
  resetDir(stageDir);

  const rawManifest = JSON.parse(
    fs.readFileSync(path.join(__dirname, "manifest.json"), "utf8")
  );
  const manifest = transformManifest(structuredClone(rawManifest));
  fs.writeFileSync(
    path.join(stageDir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n"
  );

  for (const file of RUNTIME_FILES) {
    const src = path.join(__dirname, file);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing runtime file: ${src}`);
    }
    fs.copyFileSync(src, path.join(stageDir, file));
  }

  const zipPath = path.join(distDir, `smv-claude-bridge-${targetName}.zip`);
  fs.rmSync(zipPath, { force: true });
  execFileSync("zip", ["-r", "-q", zipPath, "."], { cwd: stageDir });
  return zipPath;
}

fs.mkdirSync(distDir, { recursive: true });

const chromiumZip = buildTarget("chromium", (m) => {
  delete m.browser_specific_settings;
  m.background = { service_worker: "background.js" };
  return m;
});

const firefoxZip = buildTarget("firefox", (m) => {
  m.background = { scripts: ["background.js"] };
  m.browser_specific_settings = {
    gecko: {
      id: "smv-claude-bridge@searchmyvacation.com",
      strict_min_version: "128.0",
    },
  };
  return m;
});

fs.rmSync(tmpRoot, { recursive: true, force: true });

console.log("Built extension bundles:");
console.log(" -", path.relative(process.cwd(), chromiumZip));
console.log(" -", path.relative(process.cwd(), firefoxZip));
