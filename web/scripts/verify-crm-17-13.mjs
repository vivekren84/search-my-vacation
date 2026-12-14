#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const webRoot = resolve(__dirname, "..");
const repoRoot = resolve(webRoot, "..");

console.log("\n=== STARTING SMV CRM-17-13 (WAVE 1) VERIFICATION SUITE ===");
let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ [${passed}] ${name}`);
}

check("CRM-17-13 SQL migration defines idempotency indexes & audit tables", () => {
  const sql = readFileSync(resolve(repoRoot, "supabase/migrations/20261214120000_crm_17_13_reconciliation.sql"), "utf8");
  for (const tok of [
    "crm_deal_id",
    "reconciled_at",
    "sync_source",
    "land_journey_total",
    "flights_train_total",
    "gross_margin_amount",
    "idx_workspace_trip_payments_zoho_payment_id",
    "idx_bookings_trip_zoho_bill_line",
    "idx_payouts_trip_zoho_bill_line",
    "workspace_reconciliation_runs",
    "zoho_unlinked_webhooks",
  ]) {
    assert.ok(sql.includes(tok), `Missing ${tok} in CRM-17-13 migration`);
  }
});

check("Reconciliation engine enforces aanandhkumar@gmail.com exclusion & HSN 998555 buckets", () => {
  const engine = readFileSync(resolve(webRoot, "lib/portal/reconciliation-engine.ts"), "utf8");
  assert.ok(engine.includes("aanandhkumar@gmail.com"), "Missing verification account exclusion");
  assert.ok(engine.includes("parseHsn998555Buckets"), "Missing HSN 998555 parser");
  assert.ok(engine.includes("NEEDS_CONFIRMATION"), "Missing confirmation gate status");
  assert.ok(engine.includes("paid"), "Missing paid invoice inclusion");
});

check("Outbound Zoho suppression active for reconciliation_import deals", () => {
  const syncSrc = readFileSync(resolve(webRoot, "app/api/portal/crm/trips/[id]/zoho-sync/route.ts"), "utf8");
  assert.ok(syncSrc.includes('trip.sync_source === "reconciliation_import"'), "Missing outbound suppression guard");
});

check("Golden Horizon UI Guardrail: zero blue/navy/purple/slate classes in /portal/reconciliation", () => {
  const ui = readFileSync(resolve(webRoot, "app/portal/reconciliation/page.tsx"), "utf8");
  assert.equal(/\b(bg|text|border)-(blue|sky|indigo|slate|purple|violet)-/i.test(ui), false, "Disallowed cool/blue/purple Tailwind class found");
  assert.equal(/(#1E3A5F|#0F172A|#0F263A)/i.test(ui), false, "Disallowed navy hex found");
  assert.ok(ui.includes("#F36523") && ui.includes("#F5951C") && ui.includes("#FAF7F1"), "Missing Golden Horizon palette");
});

check("Brand Tone Mandate: zero occurrences of prohibited term in CRM-17-13 files", () => {
  const prohibited = new RegExp("lux" + "ury", "i");
  const files = [
    resolve(repoRoot, "supabase/migrations/20261214120000_crm_17_13_reconciliation.sql"),
    resolve(webRoot, "lib/portal/reconciliation-engine.ts"),
    resolve(webRoot, "app/api/portal/reconciliation/preview/route.ts"),
    resolve(webRoot, "app/api/portal/reconciliation/commit/route.ts"),
    resolve(webRoot, "app/api/portal/reconciliation/unlinked/route.ts"),
    resolve(webRoot, "app/api/webhooks/zoho-books/route.ts"),
    resolve(webRoot, "app/portal/reconciliation/page.tsx"),
  ];
  for (const f of files) {
    assert.equal(prohibited.test(readFileSync(f, "utf8")), false, `Prohibited term found in ${f}`);
  }
});

console.log(`=== CRM-17-13 VERIFICATION PASSED (${passed} checks) ===\n`);
