#!/usr/bin/env node
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const webRoot = resolve(__dirname, "..");
const repoRoot = resolve(webRoot, "..");

console.log("\n=== STARTING SMV RELEASE 1.7 VERIFICATION SUITE ===");
let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ [${passed}] ${name}`);
}

check("R1.7 foundational migration defines all required tables & columns", () => {
  const sql = readFileSync(resolve(repoRoot, "supabase/migrations/20261214000000_r17_schema_foundation.sql"), "utf8");
  for (const token of [
    "inbound_enquiries",
    "membership_plan_configs",
    "workspace_vendor_payouts",
    "zoho_sync_queue",
    "customer_identity_documents",
    "auth_user_id",
    "zoho_estimate_number",
    "zoho_salesorder_number",
    "zoho_invoice_number",
    "zoho_po_number",
    "zoho_bill_number",
    "marketing_opt_out",
  ]) {
    assert.ok(sql.includes(token), `Missing ${token} in R1.7 migration`);
  }
});

check("All R1.7 API routes & UI components exist", () => {
  const files = [
    "app/api/portal/crm/inbound-leads/route.ts",
    "app/api/portal/crm/inbound-leads/[id]/route.ts",
    "app/api/portal/crm/membership-configs/route.ts",
    "app/api/portal/crm/customers/[id]/raahi-context/route.ts",
    "app/api/portal/crm/customers/[id]/documents/route.ts",
    "app/api/portal/crm/newsletter/route.ts",
    "app/api/portal/crm/task-inbox/route.ts",
    "app/api/portal/crm/trips/[id]/letterhead/route.ts",
    "app/api/portal/crm/trips/[id]/payouts/route.ts",
    "app/api/portal/crm/trips/[id]/zoho-sync/route.ts",
    "app/api/portal/crm/quotes/expiry-reminders/route.ts",
    "app/api/portal/crm/analytics/route.ts",
    "app/api/portal/itineraries/narrative-copilot/route.ts",
    "app/api/customer/documents/route.ts",
    "app/api/customer/documents/reveal/route.ts",
    "lib/zoho/books-client.ts",
    "lib/portal/two-bucket-cost.ts",
    "lib/portal/letterhead-templates.ts",
    "lib/portal/identity-vault.ts",
  ];
  for (const f of files) {
    assert.ok(existsSync(resolve(webRoot, f)), `Missing R1.7 file: ${f}`);
  }
});

check("Zoho PO -> BI bill number auto-derivation logic", () => {
  const src = readFileSync(resolve(webRoot, "lib/zoho/books-client.ts"), "utf8");
  assert.ok(src.includes("deriveBillNumberFromPo"), "Missing deriveBillNumberFromPo");
  assert.ok(src.includes("BI-"), "Missing BI- prefix derivation");
});

check("Official SMV Letterhead contains required brand & contact elements", () => {
  const src = readFileSync(resolve(webRoot, "lib/portal/letterhead-templates.ts"), "utf8");
  for (const token of [
    "SEARCH MY",
    "+91 89258 38541/42/43/44",
    "bookings@searchmyvacation.com",
    "www.searchmyvacation.com",
    "More than a trip, It’s an Experience.",
    "quotation",
    "booking_confirmation",
    "payment_receipt",
  ]) {
    assert.ok(src.includes(token), `Missing letterhead token: ${token}`);
  }
});

check("Two-Bucket Cost Guardrail & Vault Masking helpers present", () => {
  const tb = readFileSync(resolve(webRoot, "lib/portal/two-bucket-cost.ts"), "utf8");
  assert.ok(tb.includes("All-In Curated Land Journey"), "Missing Bucket 1 title");
  assert.ok(tb.includes("Indicative Flights / Train"), "Missing Bucket 2 title");
  const vault = readFileSync(resolve(webRoot, "lib/portal/identity-vault.ts"), "utf8");
  assert.ok(vault.includes("XXXX-XXXX-"), "Missing Aadhaar masking pattern");
  assert.ok(vault.includes("aes-256-gcm"), "Missing AES-256-GCM encryption");
});

check("Brand Tone Mandate: zero occurrences of prohibited term in R1.7 files", () => {
  const prohibited = new RegExp("lux" + "ury", "i");
  const r17Files = [
    resolve(repoRoot, "docs/10-Backlog/SMV_R1.7_Release_Plan.md"),
    resolve(repoRoot, "docs/10-Backlog/SMV_R1.7_Governance_and_Operations_Runbook.md"),
    resolve(repoRoot, "supabase/migrations/20261214000000_r17_schema_foundation.sql"),
    resolve(webRoot, "lib/portal/letterhead-templates.ts"),
    resolve(webRoot, "lib/portal/two-bucket-cost.ts"),
    resolve(webRoot, "lib/portal/identity-vault.ts"),
    resolve(webRoot, "lib/zoho/books-client.ts"),
    resolve(webRoot, "components/customer/DocumentVaultSection.tsx"),
    resolve(webRoot, "components/portal/ExecutiveAnalyticsModal.tsx"),
    resolve(webRoot, "components/portal/LetterheadModal.tsx"),
    resolve(webRoot, "components/portal/ZohoAndPayoutsPanel.tsx"),
    resolve(webRoot, "components/portal/InboundLeadsModal.tsx"),
    resolve(webRoot, "components/portal/TaskInboxModal.tsx"),
  ];
  for (const f of r17Files) {
    const content = readFileSync(f, "utf8");
    assert.equal(prohibited.test(content), false, `Prohibited term found in ${f}`);
  }
});

console.log(`=== R1.7 VERIFICATION PASSED (${passed} checks) ===\n`);
