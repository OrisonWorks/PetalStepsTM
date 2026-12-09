import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  consentedContactFromNote,
  isInterestAction,
  preservesHistoricalSale,
  requiresReceiptEvidence,
  requiresSaleEvidence,
} from "../src/lib/operations-policy.mjs";

test("interest is demand evidence, not a sale", () => {
  assert.equal(isInterestAction("interest"), true);
  assert.equal(requiresSaleEvidence("interest"), false);
});

test("new sold actions require receipt and photo evidence", () => {
  assert.equal(requiresSaleEvidence("sold"), true);
  assert.equal(requiresReceiptEvidence("sold"), true);
  assert.equal(requiresSaleEvidence("remove"), false);
  assert.equal(requiresReceiptEvidence("remove"), false);
});

test("historical evidence backfill preserves the original sale fields", () => {
  const original = { ts: "2026-01-02T10:00:00Z", model: "PS-01", size: "39", revenue: 650 };
  const result = preservesHistoricalSale(original, { receiptNo: "PS-0001", photoUrl: "https://example.com/photo.jpg" });
  assert.deepEqual(result, { ...original, evidence: { receiptNo: "PS-0001", photoUrl: "https://example.com/photo.jpg" } });
  assert.equal(result.ts, original.ts);
  assert.equal(result.revenue, original.revenue);
});

test("only explicit consent markers expose lead contact context", () => {
  assert.deepEqual(
    consentedContactFromNote("interest · for Tumelo · tel 260770471308"),
    { name: "Tumelo", phone: "260770471308" },
  );
  assert.equal(consentedContactFromNote("interest"), null);
});

test("the knowledge map keeps source and guardrail fields", async () => {
  const source = await readFile(new URL("../src/lib/operations-knowledge.ts", import.meta.url), "utf8");
  assert.ok((source.match(/source:\s+"/g) || []).length >= 6);
  assert.ok((source.match(/guardrail:\s+"/g) || []).length >= 6);
});
