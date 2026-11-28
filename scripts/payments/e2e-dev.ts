import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { NextRequest } from "next/server";

loadEnvConfig(process.cwd());

function readProdDirectHost(): string | null {
  const prodPath = path.resolve(".env.prod.local");
  if (!fs.existsSync(prodPath)) return null;
  const content = fs.readFileSync(prodPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    if (key === "PROD_DIRECT_URL") {
      const raw = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (!raw) return null;
      return new URL(raw).hostname;
    }
  }
  return null;
}

function assertSafeDevEnvironment() {
  if (process.env.BREEZE_E2E_DEV_DB !== "yes") {
    throw new Error("Refusing to run: set BREEZE_E2E_DEV_DB=yes to run e2e-dev against the development database.");
  }
  if (process.env.EMAIL_HOST || process.env.EMAIL_USERNAME) {
    throw new Error("Refusing to run: EMAIL_HOST and EMAIL_USERNAME must be unset during e2e-dev.");
  }
  const directUrl = process.env.DIRECT_URL;
  if (!directUrl) throw new Error("Refusing to run: DIRECT_URL is missing.");
  const devHost = new URL(directUrl).hostname;
  const isLocal = devHost === "127.0.0.1" || devHost === "localhost";
  if (!isLocal) {
    const prodHost = readProdDirectHost();
    if (prodHost) {
      if (prodHost === devHost) {
        throw new Error(`Refusing to run: DIRECT_URL host (${devHost}) matches PROD_DIRECT_URL host.`);
      }
    } else if (process.env.BREEZE_E2E_ALLOW_REMOTE_HOST !== devHost) {
      throw new Error(
        `Refusing to run: DIRECT_URL host (${devHost}) is remote and .env.prod.local is absent. Set BREEZE_E2E_ALLOW_REMOTE_HOST=${devHost} if approved for this test database.`,
      );
    }
  }
}

type CheckRow = { check: string; status: "PASS" | "FAIL"; detail: string };

async function main() {
  assertSafeDevEnvironment();

  const { prisma } = await import("../../lib/prisma");
  const { createCheckout, submitPayment } = await import("../../lib/payments/customer");
  const { reconcileAccount } = await import("../../lib/payments/service");
  const { csvGrid, suggestColumns } = await import("../../lib/payments/statements");
  const { commitStatement } = await import("../../lib/payments/import");
  const { sha256 } = await import("../../lib/payments/core");
  const { labelReviewCredits, reviewLabelsFor } = await import("../../lib/payments/review-labels");

  const results: CheckRow[] = [];
  const record = (check: string, ok: boolean, detail: string) => {
    results.push({ check, status: ok ? "PASS" : "FAIL", detail });
    if (!ok) throw new Error(`Check failed [${check}]: ${detail}`);
  };

  const runTag = `e2e-${randomUUID().slice(0, 8)}`;
  const createdEventIds: string[] = [];
  const createdAccountIds: string[] = [];
  const createdTokens: string[] = [];
  const createdStatementIds: string[] = [];

  try {
    const event = await prisma.eventItem.create({
      data: {
        event_name: `E2E Fictional Event (${runTag})`,
        event_description: "Fictional E2E test event",
        event_price: 800,
        registration_open: true,
      },
    });
    createdEventIds.push(event.id);

    const existingActive = await prisma.paymentAccount.findFirst({ where: { active: true } });
    const account = await prisma.paymentAccount.create({
      data: {
        label: `E2E Test Account (${runTag})`,
        bankName: "Fictional Test Bank",
        accountLast4: "9999",
        upiId: `${runTag}@examplebank`,
        payeeName: "Breeze Fictional E2E",
        active: !existingActive,
        noteMatchingVerified: true,
        createdBy: `E2E_${runTag}`,
      },
    });
    createdAccountIds.push(account.id);

    const origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const makeOrderViaCheckout = async (emailPrefix: string) => {
      if (existingActive && !account.active) {
        // Use direct Prisma setup when another active receiving account already exists.
        const token = `${runTag}-${emailPrefix}-${randomUUID().slice(0, 12)}`;
        const ref = `BZ27E2E${randomUUID().replace(/-/g, "").toUpperCase().slice(0, 7).replace(/[01IO]/g, "A")}`;
        await prisma.pendingTransaction.create({
          data: {
            id: token,
            cart: { [event.id]: { SINGLE: 1 } },
            pricingSnapshot: { [event.id]: { SINGLE: 800 } },
            amount: BigInt(800),
            accommodation: [],
            accommodation_price: BigInt(0),
            paymentReference: ref,
            paymentAccountId: account.id,
            paymentUpiId: account.upiId,
            paymentPayeeName: account.payeeName,
          },
        });
        createdTokens.push(token);
        const form = new FormData();
        for (const [k, v] of Object.entries({
          token,
          stage: "prepare",
          name: `Fictional ${emailPrefix}`,
          email: `${runTag}-${emailPrefix}@example.test`,
          phone: "9876543210",
          rollNumber: `E2E-${emailPrefix}`,
          college_status: "Fictional University, 2027",
          amount: "800",
        })) {
          form.set(k, v);
        }
        const res = await submitPayment(new NextRequest(`${origin}/api/pay`, { method: "POST", headers: { origin }, body: form }));
        assert.equal(res.status, 200, await res.clone().text());
        return prisma.submittedTransaction.findUniqueOrThrow({ where: { token } });
      }
      const checkoutRes = await createCheckout(
        new NextRequest(`${origin}/api/checkout`, {
          method: "POST",
          headers: { "Content-Type": "application/json", origin },
          body: JSON.stringify({ cart: { [event.id]: { SINGLE: 1 } } }),
        }),
      );
      assert.equal(checkoutRes.status, 200, await checkoutRes.clone().text());
      const { id: token } = (await checkoutRes.json()) as { id: string };
      createdTokens.push(token);
      const form = new FormData();
      for (const [k, v] of Object.entries({
        token,
        stage: "prepare",
        name: `Fictional ${emailPrefix}`,
        email: `${runTag}-${emailPrefix}@example.test`,
        phone: "9876543210",
        rollNumber: `E2E-${emailPrefix}`,
        college_status: "Fictional University, 2027",
        amount: "800",
      })) {
        form.set(k, v);
      }
      const payRes = await submitPayment(new NextRequest(`${origin}/api/pay`, { method: "POST", headers: { origin }, body: form }));
      assert.equal(payRes.status, 200, await payRes.clone().text());
      return prisma.submittedTransaction.findUniqueOrThrow({ where: { token } });
    };

    const orderExact = await makeOrderViaCheckout("exact");
    const orderWrongAmt = await makeOrderViaCheckout("wrongamt");
    const orderReversal = await makeOrderViaCheckout("reversal");
    const orderDup1 = await makeOrderViaCheckout("dup1");
    const orderDup2 = await makeOrderViaCheckout("dup2");

    const sharedRef = `6198${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    const exactBankRef = `6191${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    const wrongBankRef = `6192${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    const revBankRef = `6193${String(Math.floor(10000000 + Math.random() * 89999999))}`;

    await prisma.submittedTransaction.updateMany({
      where: { token: { in: [orderDup1.token, orderDup2.token] } },
      data: { claimedBankReference: sharedRef, paymentReportedAt: new Date() },
    });

    record("1. Setup account & fictional orders", true, `Created 1 account and 5 @example.test orders`);

    const todayIso = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    const importCsv = async (name: string, rowsCsv: string) => {
      const csv = `Date,Description,Credit,Debit,Bank Reference\n${rowsCsv}`;
      const grid = csvGrid(csv);
      const statement = await prisma.bankStatement.create({
        data: {
          accountId: account.id,
          fileHash: sha256(`${runTag}:${name}:${csv}`),
          filename: `${runTag}-${name}.csv`,
          format: "CSV",
          extractedRows: { headers: grid.headers, rows: grid.rows, warnings: [] },
          sourceText: csv,
          importedBy: `E2E_${runTag}`,
        },
      });
      createdStatementIds.push(statement.id);
      return commitStatement(
        {
          statementId: statement.id,
          columns: suggestColumns(grid.headers),
          dateOrder: "DMY",
          accountConfirmed: true,
          extractionConfirmed: true,
        },
        `E2E_${runTag}`,
      );
    };

    const stmt1 = await importCsv(
      "initial",
      [
        `${todayIso},UPI/CR/BREEZE ${orderExact.paymentReference},800.00,,${exactBankRef}`,
        `${todayIso},UPI/CR/BREEZE ${orderWrongAmt.paymentReference},500.00,,${wrongBankRef}`,
        `${todayIso},UPI/CR/BREEZE ${orderReversal.paymentReference},800.00,,${revBankRef}`,
        `${todayIso},UPI/CR/FICTIONAL SHARED CREDIT,800.00,,${sharedRef}`,
      ].join("\n"),
    );
    assert.equal(stmt1.imported, 4);

    await reconcileAccount(account.id, `E2E_${runTag}`);

    // Now import a later reversal debit for orderReversal's bank reference.
    const stmt2 = await importCsv(
      "reversal",
      `${todayIso},UPI reversal refund chargeback, ,800.00,${revBankRef}`,
    );
    assert.equal(stmt2.imported, 1);

    await reconcileAccount(account.id, `E2E_${runTag}`);

    const beforeLabelOrders = await prisma.submittedTransaction.findMany({
      where: { token: { in: createdTokens } },
      select: { token: true, paymentStatus: true, approved: true, paymentReference: true, claimedBankReference: true, bankReference: true, paymentAccountId: true },
    });
    const byTokenBefore = new Map(beforeLabelOrders.map(o => [o.token, o]));

    assert.equal(byTokenBefore.get(orderExact.token)?.paymentStatus, "APPROVED");
    assert.equal(byTokenBefore.get(orderExact.token)?.approved, true);
    assert.equal(byTokenBefore.get(orderWrongAmt.token)?.paymentStatus, "NEEDS_REVIEW");
    assert.equal(byTokenBefore.get(orderWrongAmt.token)?.approved, false);
    assert.equal(byTokenBefore.get(orderReversal.token)?.paymentStatus, "APPROVED_REVIEW_REQUIRED");
    assert.equal(byTokenBefore.get(orderReversal.token)?.approved, true);
    assert.equal(byTokenBefore.get(orderDup1.token)?.paymentStatus, "NEEDS_REVIEW");
    assert.equal(byTokenBefore.get(orderDup2.token)?.paymentStatus, "NEEDS_REVIEW");

    record(
      "2-3a. Matching outcomes (exact, wrong amount, reversal, contested)",
      true,
      "exact=APPROVED, wrongAmt=NEEDS_REVIEW, reversal=APPROVED_REVIEW_REQUIRED, dup1/2=NEEDS_REVIEW",
    );

    const labelResult = await labelReviewCredits(account.id);
    if (labelResult.error) throw new Error(`Clef labelling failed: ${labelResult.error}`);
    assert.ok(labelResult.labelled >= 3, `Expected at least 3 review credits labelled, got ${labelResult.labelled}`);

    const afterLabelOrders = await prisma.submittedTransaction.findMany({
      where: { token: { in: createdTokens } },
      select: { token: true, paymentStatus: true, approved: true, paymentReference: true, claimedBankReference: true, bankReference: true, paymentAccountId: true },
    });
    for (const after of afterLabelOrders) {
      const before = byTokenBefore.get(after.token)!;
      assert.equal(after.paymentStatus, before.paymentStatus, `Status changed after labelling for ${after.token}`);
      assert.equal(after.approved, before.approved, `Approved flag changed after labelling for ${after.token}`);
    }

    const reviewOrders = afterLabelOrders.filter(o => o.paymentStatus === "NEEDS_REVIEW" || o.paymentStatus === "APPROVED_REVIEW_REQUIRED");
    const reviewLabels = await reviewLabelsFor(reviewOrders);
    assert.ok((reviewLabels.get(orderWrongAmt.token)?.length ?? 0) >= 1, "orderWrongAmt should have Clef label");
    assert.ok((reviewLabels.get(orderReversal.token)?.length ?? 0) >= 1, "orderReversal should have Clef label");
    assert.ok((reviewLabels.get(orderDup1.token)?.length ?? 0) >= 1, "orderDup1 should have Clef label");
    assert.ok((reviewLabels.get(orderDup2.token)?.length ?? 0) >= 1, "orderDup2 should have Clef label");
    const modelsSeen = [...reviewLabels.values()].flat().map(l => l.model);
    assert.ok(modelsSeen.every(m => m?.startsWith("cloudflare:")), `Expected cloudflare:* model, saw ${JSON.stringify(modelsSeen)}`);

    record(
      "3b. Clef labelling & status invariance",
      true,
      `Labelled ${labelResult.labelled} bank entries; 0 order status changes`,
    );

    // Step 4: Remove Cloudflare (and fallback AI) settings from process.env and verify matching works without labelling.
    const savedEnv: Record<string, string | undefined> = {};
    for (const key of ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_CLEF_MODEL", "TYPESAFE_API_KEY", "AI_GATEWAY_API_KEY"]) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    try {
      const orderNoAiExact = await makeOrderViaCheckout("noai-exact");
      const orderNoAiReview = await makeOrderViaCheckout("noai-review");
      const noAiExactRef = `6194${String(Math.floor(10000000 + Math.random() * 89999999))}`;
      const noAiWrongRef = `6195${String(Math.floor(10000000 + Math.random() * 89999999))}`;
      await importCsv(
        "no-ai",
        [
          `${todayIso},UPI/CR/BREEZE ${orderNoAiExact.paymentReference},800.00,,${noAiExactRef}`,
          `${todayIso},UPI/CR/BREEZE ${orderNoAiReview.paymentReference},450.00,,${noAiWrongRef}`,
        ].join("\n"),
      );
      await reconcileAccount(account.id, `E2E_${runTag}`);
      const noAiLabel = await labelReviewCredits(account.id);
      assert.equal(noAiLabel.labelled, 0);

      const postNoAiExact = await prisma.submittedTransaction.findUniqueOrThrow({ where: { token: orderNoAiExact.token } });
      const postNoAiRev = await prisma.submittedTransaction.findUniqueOrThrow({ where: { token: orderNoAiReview.token } });
      assert.equal(postNoAiExact.paymentStatus, "APPROVED");
      assert.equal(postNoAiRev.paymentStatus, "NEEDS_REVIEW");

      const unlabelledCredit = await prisma.bankCredit.findFirstOrThrow({
        where: { accountId: account.id, bankReference: noAiWrongRef },
      });
      assert.equal(unlabelledCredit.jevLabel, null);
      assert.equal(unlabelledCredit.jevCheckedAt, null);

      record("4. Matching works with Cloudflare env removed", true, "orderNoAiExact=APPROVED, no new labels added");
    } finally {
      for (const [key, val] of Object.entries(savedEnv)) {
        if (val !== undefined) process.env[key] = val;
      }
    }
  } finally {
    // Cleanup only rows created by this run, by ID.
    if (createdTokens.length) {
      await prisma.confirmedEvent.deleteMany({ where: { token: { in: createdTokens } } });
      await prisma.confirmedMerch.deleteMany({ where: { token: { in: createdTokens } } });
      await prisma.paymentAudit.deleteMany({ where: { token: { in: createdTokens } } });
      await prisma.paymentEmail.deleteMany({ where: { token: { in: createdTokens } } });
      await prisma.submittedTransaction.deleteMany({ where: { token: { in: createdTokens } } });
      await prisma.pendingTransaction.deleteMany({ where: { id: { in: createdTokens } } });
    }
    if (createdStatementIds.length) {
      await prisma.bankCredit.deleteMany({ where: { statementId: { in: createdStatementIds } } });
      await prisma.bankStatement.deleteMany({ where: { id: { in: createdStatementIds } } });
    }
    if (createdAccountIds.length) {
      await prisma.paymentAccount.deleteMany({ where: { id: { in: createdAccountIds } } });
    }
    if (createdEventIds.length) {
      await prisma.eventItem.deleteMany({ where: { id: { in: createdEventIds } } });
    }
    await prisma.$disconnect();
  }

  console.log("\n=== E2E Dev Verification Summary ===");
  console.table(results);
}

main().catch(error => {
  console.error("E2E DEV FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
