import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { newPaymentReference, orderReferences, normalizeBankReference, moneyToPaise, statementDate, upiPaymentUrl, exactPaymentMatch, isReversalDescription, detectReceiptImageType, MatchOrder, MatchCredit } from "../../lib/payments/core";

const reference = "BZ27ABCDEFGHJK";
const order: MatchOrder = { token: "order", paymentAccountId: "account-a", paymentReference: reference, claimedBankReference: null, amount: BigInt(800), created_at: new Date("2026-01-05T10:00:00Z"), approved: false, rejected: false };
const credit: MatchCredit = { id: "credit", accountId: "account-a", bankReference: "612345678901", amountPaise: BigInt(80000), direction: "CREDIT", description: `UPI BREEZE ${reference}`, orderReferences: [reference], conflict: false, bookedAt: new Date("2026-01-05"), reviewed: true, matchedToken: null };

test("UPI QR preserves recipient, amount, and public order code with %20 encoding and without tr or fake merchant tags", () => {
  const raw = upiPaymentUrl({ upiId: "recipient@bank", payeeName: "Test Person", amount: "800", reference });
  assert.equal(raw.includes("+"), false);
  assert.ok(raw.includes("pn=Test%20Person"));
  assert.ok(raw.includes(`tn=BREEZE%20${reference}`));
  const url = new URL(raw);
  assert.equal(url.searchParams.get("am"), "800.00");
  assert.equal(url.searchParams.get("cu"), "INR");
  assert.equal(url.searchParams.get("tn"), `BREEZE ${reference}`);
  assert.equal(url.searchParams.get("pa"), "recipient@bank");
  assert.equal(url.searchParams.get("pn"), "Test Person");
  for (const omitted of ["tr", "mc", "mode", "purpose", "sign"]) {
    assert.equal(url.searchParams.has(omitted), false);
  }
  assert.throws(() => upiPaymentUrl({ upiId: "bad", payeeName: "Test Person", amount: "800", reference }));
  assert.throws(() => upiPaymentUrl({ upiId: "recipient@bank", payeeName: "   ", amount: "800", reference }));
  assert.throws(() => upiPaymentUrl({ upiId: "recipient@bank", payeeName: "Test Person", amount: "800", reference: "BAD" }));
});
test("references cannot be guessed from amounts or silently shortened", () => {
  assert.deepEqual(orderReferences(`UPI/${reference}/612345678901`), [reference]);
  assert.equal(normalizeBankReference("6123 4567 8901"), "612345678901");
  assert.throws(() => normalizeBankReference(reference));
  assert.throws(() => normalizeBankReference("123456789"));
  assert.equal(new Set(Array.from({ length: 5000 }, newPaymentReference)).size, 5000);
});
test("amounts use exact integer paise and dates reject ambiguous invalid calendars", () => {
  assert.equal(moneyToPaise("₹1,800.01"), BigInt(180001));
  assert.throws(() => moneyToPaise("800.001"));
  assert.throws(() => moneyToPaise("-800"));
  assert.equal(statementDate("05/01/2026").toISOString(), "2026-01-05T00:00:00.000Z");
  assert.equal(statementDate("05/01/2026", "MDY").toISOString(), "2026-05-01T00:00:00.000Z");
  assert.throws(() => statementDate("31/02/2026"));
});
test("one exact validated incoming credit is eligible even if customer never clicks I've paid", () => {
  assert.equal(exactPaymentMatch(order, [credit], true).credit?.id, credit.id);
  assert.equal(exactPaymentMatch({ ...order, created_at: new Date("2026-01-04T20:00:00Z") }, [credit], true).credit?.id, credit.id);
});
test("wrong amount, account, missing reference, conflicting claim, and allocation never approve", () => {
  for (const change of [{ amountPaise: BigInt(79900) }, { accountId: "account-b" }, { bankReference: null }, { conflict: true }, { reviewed: false }, { matchedToken: "other-order" }, { orderReferences: [reference, "BZ27JKLMNPQRST"] }]) {
    assert.equal(exactPaymentMatch(order, [{ ...credit, ...change }], true).credit, null);
  }
  assert.equal(exactPaymentMatch({ ...order, claimedBankReference: "612345678999" }, [credit], true).credit, null);
});
test("unverified personal-account notes, debits, reversals and duplicate credits go to review", () => {
  assert.equal(exactPaymentMatch(order, [credit], false).credit, null);
  assert.equal(exactPaymentMatch(order, [credit, { ...credit, id: "debit", direction: "DEBIT" }], true).credit, null);
  assert.equal(exactPaymentMatch(order, [credit, { ...credit, id: "duplicate" }], true).credit, null);
  assert.equal(exactPaymentMatch(order, [{ ...credit, description: `UPI reversal ${reference}` }], true).credit, null);
  assert.equal(exactPaymentMatch(order, [{ ...credit, bookedAt: new Date("2026-01-04") }], true).credit, null);
});
test("complete customer bank reference can match without note support; another order's code blocks it", () => {
  const claimed = { ...order, claimedBankReference: credit.bankReference };
  assert.equal(exactPaymentMatch(claimed, [{ ...credit, orderReferences: [] }], false).credit?.id, credit.id);
  assert.equal(exactPaymentMatch(claimed, [{ ...credit, orderReferences: ["BZ27JKLMNPQRST"] }], false).credit, null);
});

test("isReversalDescription detects REV/RET/RTN/return and Hindi/Hinglish reversals from comparison fixtures", () => {
  const fixturePath = path.resolve("tests/payments/fixtures/clef-comparison.json");
  const rows: { id: string; group: string; text: string }[] = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  const reversalRows = rows.filter(r => r.group === "reversal");
  const incomingRows = rows.filter(r => r.group === "incoming");
  assert.ok(reversalRows.length >= 20);
  for (const row of reversalRows) {
    assert.equal(isReversalDescription(row.text), true, `Expected reversal match for ${row.id}`);
    assert.equal(exactPaymentMatch(order, [{ ...credit, description: `${row.text} ${reference}` }], true).credit, null);
  }
  for (const row of incomingRows) {
    assert.equal(isReversalDescription(row.text), false, `Unexpected reversal match for ${row.id}`);
  }
});

test("detectReceiptImageType checks JPEG, PNG, and WebP magic bytes", () => {
  assert.equal(detectReceiptImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(detectReceiptImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])), "image/png");
  assert.equal(detectReceiptImageType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])), "image/webp");
  assert.equal(detectReceiptImageType(new TextEncoder().encode("<html>not an image</html>")), null);
  assert.equal(detectReceiptImageType(new Uint8Array([0xff, 0xd8])), null);
});
