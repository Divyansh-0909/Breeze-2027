import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createServer } from "node:net";
// @ts-expect-error The package exports types via node16 resolution; tsx resolves it at runtime.
import EmbeddedPostgres from "embedded-postgres";
import { NextRequest } from "next/server";

async function main() {
  const listener = createServer();
  await new Promise<void>(resolve => listener.listen(0, "127.0.0.1", resolve));
  const port = (listener.address() as { port: number }).port;
  await new Promise<void>(resolve => listener.close(() => resolve()));
  const directory = path.resolve(".payment-test-data", randomUUID());
  if (!directory.startsWith(path.resolve(".payment-test-data") + path.sep)) throw new Error("Invalid isolated test directory.");
  const password = randomBytes(20).toString("hex");
  const database = new EmbeddedPostgres({ databaseDir: directory, user: "postgres", password, port, persistent: true, createPostgresUser: false, postgresFlags: ["-h", "127.0.0.1"], onLog: () => {}, onError: () => {} });
  let prisma: typeof import("../../lib/prisma").prisma;
  try {
    await database.initialise(); await database.start(); await database.createDatabase("breeze_payment_tests");
    process.env.DATABASE_URL = process.env.DIRECT_URL = `postgresql://postgres:${password}@127.0.0.1:${port}/breeze_payment_tests`;
    const clearExternalEnv = () => {
      for (const key of ["EMAIL_HOST", "EMAIL_PORT", "EMAIL_SECURE", "EMAIL_USERNAME", "EMAIL_PASSWORD", "EMAIL_FROM", "TYPESAFE_API_KEY", "TYPESAFE_MODEL", "AI_GATEWAY_API_KEY", "AI_GATEWAY_JEV_MODEL", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_CLEF_MODEL"]) delete process.env[key];
    };
    clearExternalEnv();
    const migration = spawnSync(process.execPath, [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"], { env: process.env, encoding: "utf8" });
    assert.equal(migration.status, 0, migration.stderr);
    ({ prisma } = await import("../../lib/prisma"));
    clearExternalEnv();
    const { createCheckout, submitPayment } = await import("../../lib/payments/customer");
    const { approvePayment, reconcileAccount } = await import("../../lib/payments/service");
    const { csvGrid, suggestColumns } = await import("../../lib/payments/statements");
    const { commitStatement } = await import("../../lib/payments/import");
    const { sha256 } = await import("../../lib/payments/core");
    const accountA = await prisma.paymentAccount.create({ data: { label: "Test account A", bankName: "Test bank", accountLast4: "1234", upiId: "test-a@bank", payeeName: "Test A", createdBy: "TEST", active: true, noteMatchingVerified: true } });
    const accountB = await prisma.paymentAccount.create({ data: { label: "Test account B", bankName: "Test bank", accountLast4: "5678", upiId: "test-b@bank", payeeName: "Test B", createdBy: "TEST" } });
    await assert.rejects(prisma.paymentAccount.update({ where: { id: accountB.id }, data: { active: true } }), /Unique constraint/);
    const eventId = randomUUID();
    await prisma.eventItem.create({ data: { id: eventId, event_name: "Integration event", event_price: 800, event_pair_price: 1500 } });
    const request = (body: unknown) => new NextRequest("http://localhost:3000/api/checkout", { method: "POST", headers: { "Content-Type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify(body) });
    const checkout = async (cart: Record<string, Record<string, number>> = { [eventId]: { SINGLE: 1 } }) => {
      const response = await createCheckout(request({ cart, amount: 1 }));
      assert.equal(response.status, 200, await response.clone().text());
      return (await response.json()).id as string;
    };
    const prepare = async (token: string, email: string) => {
      const form = new FormData();
      for (const [key, value] of Object.entries({ token, stage: "prepare", name: "Example Student", email, phone: "9876543210", rollNumber: "TEST123", college_status: "Example College, 2027", amount: "1" })) form.set(key, value);
      return submitPayment(new NextRequest("http://localhost:3000/api/pay", { method: "POST", headers: { origin: "http://localhost:3000" }, body: form }));
    };
    const token = await checkout();
    const prepared = await prepare(token, "first@example.invalid");
    assert.equal(prepared.status, 200, await prepared.clone().text());
    const preparedBody = await prepared.json();
    assert.equal(new URL(preparedBody.paymentUrl).searchParams.get("am"), "800.00");
    let order = await prisma.submittedTransaction.findUniqueOrThrow({ where: { token } });
    assert.equal(order.amount, BigInt(800)); assert.equal(order.paymentAccountId, accountA.id);
    assert.equal((order.pricingSnapshot as Record<string, Record<string, number>>)[eventId].SINGLE, 800);
    assert.equal((await prepare(token, "first@example.invalid")).status, 200);
    assert.equal(await prisma.submittedTransaction.count({ where: { token } }), 1);
    assert.equal((await createCheckout(request({ cart: { [eventId]: { SINGLE: -1 } } }))).status, 400);
    assert.equal((await createCheckout(request({ cart: { [randomUUID()]: { SINGLE: 1 } } }))).status, 400);
    assert.equal((await createCheckout(new NextRequest("http://localhost:3000/api/checkout", { method: "POST", headers: { origin: "https://untrusted.invalid", "Content-Type": "application/json" }, body: JSON.stringify({ cart: { [eventId]: { SINGLE: 1 } } }) }))).status, 403);
    console.log("PASS: checkout validation, server-authoritative amount, pre-payment persistence, and retries");

    await prisma.$transaction([prisma.paymentAccount.update({ where: { id: accountA.id }, data: { active: false } }), prisma.paymentAccount.update({ where: { id: accountB.id }, data: { active: true } })]);
    const nextToken = await checkout();
    assert.equal((await prisma.pendingTransaction.findUniqueOrThrow({ where: { id: nextToken } })).paymentAccountId, accountB.id);
    order = await prisma.submittedTransaction.findUniqueOrThrow({ where: { token } });
    assert.equal(order.paymentUpiId, "test-a@bank");
    console.log("PASS: account rotation preserves existing order destinations");

    const day = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    const importCsv = async (accountId: string, description: string, amount: string, bankReference: string, direction = "CREDIT", nonce = randomUUID()) => {
      const csv = `Date,Description,Credit,Debit,Bank Reference\n${day},${description},${direction === "CREDIT" ? amount : ""},${direction === "DEBIT" ? amount : ""},${bankReference}\n`;
      const grid = csvGrid(csv);
      const statement = await prisma.bankStatement.create({ data: { accountId, fileHash: sha256(csv + nonce), filename: "test.csv", format: "CSV", extractedRows: { headers: grid.headers, rows: grid.rows, warnings: [] }, sourceText: csv, importedBy: "TEST" } });
      const input = { statementId: statement.id, columns: suggestColumns(grid.headers), dateOrder: "DMY" as const, accountConfirmed: true, extractionConfirmed: true };
      return { result: await commitStatement(input, "TEST"), input };
    };
    const firstImport = await importCsv(accountA.id, `UPI BREEZE ${order.paymentReference}`, "800.00", "612345678901");
    assert.equal(firstImport.result.imported, 1);
    assert.equal((await commitStatement(firstImport.input, "TEST")).alreadyImported, true);
    const overlapping = await importCsv(accountA.id, `UPI BREEZE ${order.paymentReference}`, "800.00", "612345678901");
    assert.equal(overlapping.result.imported, 0);
    assert.equal(await prisma.bankCredit.count({ where: { accountId: accountA.id } }), 1);
    const reconciled = await reconcileAccount(accountA.id, "TEST");
    assert.equal(reconciled.approved, 1);
    order = await prisma.submittedTransaction.findUniqueOrThrow({ where: { token } });
    assert.equal(order.approved, true); assert.equal(order.bankReference, "612345678901");
    assert.equal(order.paymentReportedAt, null); // No customer "I've paid" click was needed.
    assert.ok(order.matchedCreditId);
    assert.equal(await prisma.confirmedEvent.count({ where: { token } }), 1);
    const retry = await approvePayment(token, "TEST", undefined, false);
    assert.equal(retry.changed, false);
    assert.equal(await prisma.paymentAudit.count({ where: { token, action: "AUTO_APPROVED" } }), 1);
    assert.equal(await prisma.paymentEmail.count({ where: { token, kind: "APPROVED" } }), 1);
    console.log("PASS: reviewed statements auto-confirm saved orders, deduplicate overlapping exports, and preserve one approval/receipt queue");

    await importCsv(accountA.id, "UPI reversal", "800.00", "612345678901", "DEBIT");
    await reconcileAccount(accountA.id, "TEST");
    order = await prisma.submittedTransaction.findUniqueOrThrow({ where: { token } });
    assert.equal(order.paymentStatus, "APPROVED_REVIEW_REQUIRED"); assert.equal(order.approved, true);
    assert.equal(await prisma.confirmedEvent.count({ where: { token } }), 1);
    console.log("PASS: later reversals flag review without silently deleting fulfilled registrations");

    assert.equal((await prepare(nextToken, "second@example.invalid")).status, 200);
    const thirdToken = await checkout(); assert.equal((await prepare(thirdToken, "third@example.invalid")).status, 200);
    await prisma.submittedTransaction.updateMany({ where: { token: { in: [nextToken, thirdToken] } }, data: { claimedBankReference: "612345678902" } });
    await importCsv(accountB.id, "UPI customer credit", "800.00", "612345678902");
    const contested = await reconcileAccount(accountB.id, "TEST");
    assert.equal(contested.approved, 0);
    assert.equal(await prisma.submittedTransaction.count({ where: { token: { in: [nextToken, thirdToken] }, paymentStatus: "NEEDS_REVIEW" } }), 2);
    console.log("PASS: two claims for one credit cannot race into automatic approval");
    {
      const { labelReviewCredits, reviewLabelsFor } = await import("../../lib/payments/review-labels");
      const realFetch = global.fetch;
      let jevCalls = 0;
      try {
        assert.equal((await labelReviewCredits(accountB.id)).labelled, 0, "no key: Jev is skipped");
        process.env.CLOUDFLARE_ACCOUNT_ID = "acct-test-only";
        process.env.CLOUDFLARE_API_TOKEN = "tok-test-only";
        process.env.CLOUDFLARE_CLEF_MODEL = "bad-model";
        const invalidModelLabel = await labelReviewCredits(accountB.id);
        assert.equal(invalidModelLabel.labelled, 0);
        assert.match(invalidModelLabel.skipped || "", /not configured.*CLOUDFLARE_CLEF_MODEL/i);
        delete process.env.CLOUDFLARE_ACCOUNT_ID; delete process.env.CLOUDFLARE_API_TOKEN; delete process.env.CLOUDFLARE_CLEF_MODEL;
        process.env.AI_GATEWAY_API_KEY = "gateway-test-only";
        global.fetch = (async (url: string | URL | Request, options?: RequestInit) => {
          jevCalls++;
          assert.equal(url, "https://ai-gateway.vercel.sh/typesafe/v1/systemone");
          assert.match(JSON.parse(String(options?.body)).state.untrustedStatementText, /CREDIT \| INR 800\.00 \| 612345678902/);
          return new Response(JSON.stringify({ answers: { entryKind: { choice: "incoming", confidence: 0.93 } }, usage: { input_tokens: 40 } }));
        }) as typeof fetch;
        assert.equal((await labelReviewCredits(accountB.id)).labelled, 1);
        assert.equal((await labelReviewCredits(accountB.id)).labelled, 0, "labelled entries are not sent to Jev again");
        assert.equal(jevCalls, 1);
        const reviewOrders = await prisma.submittedTransaction.findMany({ where: { token: { in: [nextToken, thirdToken] } } });
        assert.ok(reviewOrders.every(order => order.paymentStatus === "NEEDS_REVIEW" && !order.approved), "a Jev label never approves");
        const labels = await reviewLabelsFor(reviewOrders);
        assert.deepEqual(labels.get(nextToken), [{ label: "incoming", confidence: 0.93, model: "vercel-gateway:typesafe-ai/jev", bankReference: "612345678902" }]);
        assert.deepEqual(labels.get(thirdToken), labels.get(nextToken));
      } finally { global.fetch = realFetch; delete process.env.AI_GATEWAY_API_KEY; }
      console.log("PASS: Jev labels review-queue bank entries once, as a suggestion that never approves");
    }
    const manualCompetition = await Promise.allSettled([approvePayment(nextToken, "TEST", undefined, false), approvePayment(thirdToken, "TEST", undefined, false)]);
    assert.equal(manualCompetition.filter(result => result.status === "fulfilled").length, 1);
    assert.equal(await prisma.submittedTransaction.count({ where: { token: { in: [nextToken, thirdToken] }, approved: true } }), 1);
    console.log("PASS: different orders with the same bank reference cannot race into manual approval");

    const fourth = await checkout({ [eventId]: { SINGLE: 1, PAIR: 1 } });
    assert.equal((await prepare(fourth, "fourth@example.invalid")).status, 200);
    const concurrent = await Promise.all([approvePayment(fourth, "TEST", undefined, false), approvePayment(fourth, "TEST", undefined, false)]);
    assert.equal(concurrent.filter(result => result.changed).length, 1);
    assert.equal((await prisma.confirmedEvent.findUniqueOrThrow({ where: { token_id: { token: fourth, id: eventId } } })).quantity, BigInt(2));
    assert.equal(await prisma.paymentEmail.count({ where: { token: fourth, kind: "APPROVED" } }), 1);
    console.log("PASS: concurrent manual approvals are idempotent, including mixed single/pair variants");

    const { GET } = await import("../../app/api/breeze-admin/payments/accounts/route");
    const unauthorized = await GET(new NextRequest("http://localhost:3000/api/breeze-admin/payments/accounts"));
    assert.ok([401, 403, 500].includes(unauthorized.status));
    const { POST: checkReceipt } = await import("../../app/api/breeze-admin/payments/receipt-check/route");
    const unauthorizedReceipt = await checkReceipt(new NextRequest("http://localhost:3000/api/breeze-admin/payments/receipt-check", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }),
    }));
    assert.ok([401, 403, 500].includes(unauthorizedReceipt.status));
    await prisma.$executeRawUnsafe('CREATE ROLE payment_test_anon');
    await prisma.$executeRawUnsafe('GRANT SELECT ON "BankStatement", "BankCredit", "PaymentAccount" TO payment_test_anon');
    await prisma.$transaction(async tx => {
      await tx.$executeRawUnsafe('SET LOCAL ROLE payment_test_anon');
      const rows = await tx.$queryRawUnsafe<{ count: bigint }[]>('SELECT count(*) FROM "BankStatement"');
      assert.equal(rows[0].count, BigInt(0));
    });
    console.log("PASS: admin APIs require authentication and row-level security prevents direct browser-role statement reads");

    // 1. Order-level error isolation in reconcileAccount (Fix 3): a corrupted order must not stall later orders.
    const isoBadToken = `0000${randomBytes(30).toString("hex")}`.slice(0, 64);
    const isoGoodToken = `ffff${randomBytes(30).toString("hex")}`.slice(0, 64);
    const isoBadRef = "BZ27TESTBAD234";
    const isoGoodRef = "BZ27TESTGUD678";
    await prisma.submittedTransaction.create({
      data: {
        token: isoBadToken,
        name: "Corrupt Cart Order",
        email: "isobad@example.invalid",
        phone: "9876543210",
        amount: 800,
        cart: { [eventId]: null } as unknown as object, // Triggers non-PaymentError (TypeError on Object.values(null)) inside approveInTransaction.
        accommodation: [],
        accommodation_price: 0,
        paymentReference: isoBadRef,
        paymentAccountId: accountA.id,
        paymentUpiId: "test-a@bank",
        paymentPayeeName: "Test A",
        paymentStatus: "AWAITING_STATEMENT",
      },
    });
    await prisma.submittedTransaction.create({
      data: {
        token: isoGoodToken,
        name: "Good Later Order",
        email: "isogood@example.invalid",
        phone: "9876543210",
        amount: 800,
        cart: { [eventId]: { SINGLE: 1 } },
        accommodation: [],
        accommodation_price: 0,
        paymentReference: isoGoodRef,
        paymentAccountId: accountA.id,
        paymentUpiId: "test-a@bank",
        paymentPayeeName: "Test A",
        paymentStatus: "AWAITING_STATEMENT",
      },
    });
    await importCsv(accountA.id, `UPI BREEZE ${isoBadRef}`, "800.00", "612345679901");
    await importCsv(accountA.id, `UPI BREEZE ${isoGoodRef}`, "800.00", "612345679902");
    const isolatedRes = await reconcileAccount(accountA.id, "TEST");
    assert.ok(isolatedRes.approved >= 1);
    assert.equal((await prisma.submittedTransaction.findUniqueOrThrow({ where: { token: isoBadToken } })).paymentStatus, "NEEDS_REVIEW");
    assert.equal((await prisma.submittedTransaction.findUniqueOrThrow({ where: { token: isoGoodToken } })).approved, true);
    console.log("PASS: reconcileAccount isolates non-PaymentError order failures without stalling subsequent orders");

    // 2. Reversal row containing order reference flags approved order even without matching bankReference (Fix 5).
    await importCsv(accountA.id, `NEFT RTN RETURN paisa wapas BREEZE ${isoGoodRef}`, "800.00", "612345679999", "CREDIT");
    await reconcileAccount(accountA.id, "TEST");
    assert.equal((await prisma.submittedTransaction.findUniqueOrThrow({ where: { token: isoGoodToken } })).paymentStatus, "APPROVED_REVIEW_REQUIRED");
    console.log("PASS: reconcileAccount flags approved orders when a reversal/Hindi credit carries their order reference");

    // 3. Forged pending row (amount 0), server price change, magic bytes, and DB-check-before-upload (Fix 6).
    const forgedToken = randomBytes(32).toString("hex");
    await prisma.pendingTransaction.create({
      data: {
        id: forgedToken,
        amount: BigInt(0),
        cart: { [eventId]: { SINGLE: 1 } },
        accommodation: [],
        accommodation_price: BigInt(0),
        paymentReference: "BZ27FORGEDZERO",
        paymentAccountId: accountA.id,
      },
    });
    const forgedRes = await prepare(forgedToken, "forged@example.invalid");
    assert.equal(forgedRes.status, 409);
    assert.equal(await prisma.submittedTransaction.count({ where: { token: forgedToken } }), 0);
    assert.equal(await prisma.confirmedEvent.count({ where: { token: forgedToken } }), 0);

    await prisma.paymentAccount.update({ where: { id: accountB.id }, data: { active: false } });
    await prisma.paymentAccount.update({ where: { id: accountA.id }, data: { active: true } });
    const repriceToken = await checkout();
    await prisma.eventItem.update({ where: { id: eventId }, data: { event_price: 900 } });
    assert.equal((await prepare(repriceToken, "reprice@example.invalid")).status, 409);
    await prisma.eventItem.update({ where: { id: eventId }, data: { event_price: 800 } });

    const proofToken = await checkout();
    assert.equal((await prepare(proofToken, "proofcheck@example.invalid")).status, 200);
    const fakeForm = new FormData();
    fakeForm.set("token", proofToken);
    fakeForm.set("stage", "paid");
    fakeForm.set("proofImage", new File([new TextEncoder().encode("not-png-bytes")], "fake.png", { type: "image/png" }));
    assert.equal((await submitPayment(new NextRequest("http://localhost:3000/api/pay", { method: "POST", headers: { origin: "http://localhost:3000" }, body: fakeForm }))).status, 400);

    await prisma.submittedTransaction.update({ where: { token: proofToken }, data: { claimedBankReference: "612345670001" } });
    const validPngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const conflictForm = new FormData();
    conflictForm.set("token", proofToken);
    conflictForm.set("stage", "paid");
    conflictForm.set("bankReference", "612345670002");
    conflictForm.set("proofImage", new File([validPngBytes], "real.png", { type: "image/png" }));
    const conflictRes = await submitPayment(new NextRequest("http://localhost:3000/api/pay", { method: "POST", headers: { origin: "http://localhost:3000" }, body: conflictForm }));
    assert.equal(conflictRes.status, 409); // Fails at DB check before attempting Supabase upload (no Supabase env needed).
    console.log("PASS: prepare rejects forged amount=0/repricing, and paid checks magic bytes + DB conflicts before upload");

    // 4. Stale SENDING email recovery without double send (Fix 4) via local loopback SMTP stub.
    let smtpDeliveries = 0;
    const smtpServer = createServer(socket => {
      let buffer = "";
      let dataMode = false;
      socket.write("220 localhost ESMTP\r\n");
      socket.on("data", chunk => {
        buffer += chunk.toString("utf8");
        while (buffer.includes("\r\n")) {
          const idx = buffer.indexOf("\r\n");
          const line = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          if (dataMode) {
            if (line === ".") {
              dataMode = false;
              smtpDeliveries++;
              socket.write("250 OK\r\n");
            }
          } else if (/^EHLO|^HELO/i.test(line)) socket.write("250-localhost\r\n250 AUTH PLAIN LOGIN\r\n");
          else if (/^AUTH/i.test(line)) socket.write("235 OK\r\n");
          else if (/^MAIL FROM|^RCPT TO/i.test(line)) socket.write("250 OK\r\n");
          else if (/^DATA/i.test(line)) { dataMode = true; socket.write("354 End data with .\r\n"); }
          else if (/^QUIT/i.test(line)) { socket.write("221 Bye\r\n"); socket.end(); }
          else socket.write("250 OK\r\n");
        }
      });
    });
    await new Promise<void>(resolve => smtpServer.listen(0, "127.0.0.1", resolve));
    const smtpPort = (smtpServer.address() as { port: number }).port;
    try {
      process.env.EMAIL_HOST = "127.0.0.1";
      process.env.EMAIL_PORT = String(smtpPort);
      process.env.EMAIL_SECURE = "false";
      process.env.EMAIL_USERNAME = "test-smtp";
      process.env.EMAIL_PASSWORD = "test-password";
      process.env.EMAIL_FROM = "noreply@example.invalid";
      const { deliverPaymentEmail, drainPaymentEmails } = await import("../../lib/payments/email");

      // Fresh SENDING row (< 10 min) must not be re-sent.
      await prisma.paymentEmail.update({ where: { token_kind: { token: proofToken, kind: "PREPARED" } }, data: { status: "SENDING", attempts: 1, updatedAt: new Date() } });
      assert.equal((await deliverPaymentEmail(proofToken, "PREPARED")).emailSent, false);
      assert.equal(smtpDeliveries, 0);

      // Stale SENDING row (> 10 min): concurrent workers race, only one sends once.
      await prisma.$executeRaw`UPDATE "PaymentEmail" SET status = 'SENDING', "updatedAt" = timezone('UTC', now()) - interval '11 minutes' WHERE token = ${proofToken} AND kind = 'PREPARED'`;
      const race = await Promise.all([deliverPaymentEmail(proofToken, "PREPARED"), deliverPaymentEmail(proofToken, "PREPARED")]);
      assert.equal(race.filter(r => r.emailSent).length, 1);
      assert.equal(smtpDeliveries, 1);

      // Already-sent APPROVED row stuck in stale SENDING recovers to SENT without re-sending SMTP.
      await prisma.submittedTransaction.update({ where: { token }, data: { email_sent: true } });
      await prisma.$executeRaw`UPDATE "PaymentEmail" SET status = 'SENDING', "updatedAt" = timezone('UTC', now()) - interval '11 minutes' WHERE token = ${token} AND kind = 'APPROVED'`;
      // Make sure other pending/stale rows don't interfere by marking existing PREPARED rows SENT for clean drain check.
      await prisma.paymentEmail.updateMany({ where: { status: "PENDING" }, data: { status: "SENT" } });
      await drainPaymentEmails();
      assert.equal(smtpDeliveries, 1);
      assert.equal((await prisma.paymentEmail.findUniqueOrThrow({ where: { token_kind: { token, kind: "APPROVED" } } })).status, "SENT");
      console.log("PASS: stale SENDING emails recover safely without concurrent or already-sent double delivery");
    } finally {
      clearExternalEnv();
      await new Promise<void>(resolve => smtpServer.close(() => resolve()));
    }

    // 5. Contact API origin check & max lengths (Fix 7).
    const { POST: contactPost } = await import("../../app/api/contact/route");
    const badOriginContact = await contactPost(
      new NextRequest("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { origin: "https://untrusted.invalid", "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Example", email: "contact@example.invalid", phone: "9876543210", message: "Hello there, testing!" }),
      }),
    );
    assert.equal(badOriginContact.status, 403);
    const oversizedContact = await contactPost(
      new NextRequest("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { origin: "http://localhost:3000", "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Example", email: "contact@example.invalid", phone: "9876543210", message: "x".repeat(5001) }),
      }),
    );
    assert.equal(oversizedContact.status, 400);
    const okContact = await contactPost(
      new NextRequest("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { origin: "http://localhost:3000", "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Example User", email: "contact@example.invalid", phone: "9876543210", message: "Valid length contact submission." }),
      }),
    );
    assert.equal(okContact.status, 200);
    assert.equal(await prisma.contactSubmission.count({ where: { email: "contact@example.invalid" } }), 1);
    console.log("PASS: /api/contact enforces request origin and field max lengths");

    // 6. Fresh DB has trg_prevent_duplicate_event_registration installed and blocks duplicates at DB trigger level.
    const installedTriggers = await prisma.$queryRawUnsafe<{ tgname: string }[]>(
      `SELECT tgname FROM pg_trigger WHERE tgrelid = '"SubmittedTransaction"'::regclass AND NOT tgisinternal`,
    );
    assert.ok(installedTriggers.some(t => t.tgname === "trg_prevent_duplicate_event_registration"));
    const trigDupToken = randomBytes(32).toString("hex");
    await assert.rejects(
      prisma.submittedTransaction.create({
        data: {
          token: trigDupToken,
          name: "Duplicate Trigger Bypass Attempt",
          email: "first@example.invalid",
          phone: "9876543210",
          amount: BigInt(800),
          cart: { [eventId]: { SINGLE: 1 } },
          accommodation: [],
          accommodation_price: BigInt(0),
        },
      }),
      /DUPLICATE_REGISTRATION/,
    );
    const secondEventId = randomUUID();
    await prisma.eventItem.create({ data: { id: secondEventId, event_name: "Second Integration Event", event_price: 500 } });
    const trigDiffToken = randomBytes(32).toString("hex");
    await prisma.submittedTransaction.create({
      data: {
        token: trigDiffToken,
        name: "Different Event Allowed",
        email: "first@example.invalid",
        phone: "9876543210",
        amount: BigInt(500),
        cart: { [secondEventId]: { SINGLE: 1 } },
        accommodation: [],
        accommodation_price: BigInt(0),
      },
    });
    console.log("PASS: trg_prevent_duplicate_event_registration is installed on fresh Postgres and blocks same-event duplicates while allowing other events");

    // 6. EventItem duplicate-name schema constraint check (exact + trimmed/case-insensitive).
    await assert.rejects(
      prisma.eventItem.create({ data: { id: randomUUID(), event_name: "Integration event", event_price: 800 } }),
      /Unique constraint/
    );
    await assert.rejects(
      prisma.eventItem.create({ data: { id: randomUUID(), event_name: "  INTEGRATION EVENT ", event_price: 800 } }),
      /23505|Unique constraint|EventItem_event_name_normalized_key/
    );
    console.log("PASS: EventItem schema rejects exact, trimmed, and case-insensitive duplicate event names");


    // Import structured Paytm evidence and flag a receipt whose credit landed on another account.
    const wrongAccountToken = await checkout();
    assert.equal((await prepare(wrongAccountToken, "different-bank@example.invalid")).status, 200);
    const wrongAccountOrder = await prisma.submittedTransaction.findUniqueOrThrow({ where: { token: wrongAccountToken } });
    const other = wrongAccountOrder.paymentAccountId === accountA.id ? accountB : accountA;
    const crossBankRef = "820472193699";
    const verifiedStatementRow = {
      page: 1, time: "11:56", counterpartyName: "Test Student", counterpartyUpiId: "test-sender@bank",
      bankName: other.bankName, accountSuffix: other.accountLast4.slice(-2), note: null,
      referenceBox: { left: 90, bottom: 425, right: 210, top: 435 },
    };
    const paytmGrid = {
      headers: ["Date", "Description", "Amount", "Direction", "Reference"],
      rows: [[day, "Received from test payer", "800.00", "CREDIT", crossBankRef]],
      warnings: [], statementEvidence: [verifiedStatementRow],
    };
    const paytmDraft = (accountId: string) => prisma.bankStatement.create({
      data: { accountId, fileHash: sha256(randomUUID()), filename: "paytm-fixture.pdf", format: "PAYTM_PDF",
        extractedRows: paytmGrid, sourceText: "Synthetic fixture", importedBy: "TEST" },
    });
    const paytmCommit = (statementId: string) => commitStatement({
      statementId, columns: suggestColumns(paytmGrid.headers), dateOrder: "DMY",
      accountConfirmed: true, extractionConfirmed: true,
    }, "TEST");
    const wrongDraft = await paytmDraft(wrongAccountOrder.paymentAccountId!);
    await assert.rejects(paytmCommit(wrongDraft.id), /no transactions for the selected receiving account/i);
    const safeDraft = await paytmDraft(other.id);
    assert.equal((await paytmCommit(safeDraft.id)).imported, 1);
    const indexedCredit = await prisma.bankCredit.findFirstOrThrow({ where: { accountId: other.id, bankReference: crossBankRef } });
    assert.deepEqual(indexedCredit.statementEvidence, verifiedStatementRow);
    const { createCanvas } = await import("@napi-rs/canvas");
    const receiptCanvas = createCanvas(1200, 600);
    const receiptContext = receiptCanvas.getContext("2d");
    receiptContext.fillStyle = "#fff";
    receiptContext.fillRect(0, 0, 1200, 600);
    receiptContext.fillStyle = "#000";
    receiptContext.font = "36px Arial";
    ["Paytm", "Money Sent Successfully", "INR 800.00", "UPI Ref No: " + crossBankRef]
      .forEach((line, i) => receiptContext.fillText(line, 36, 90 + i * 96));
    const image = new Uint8Array(receiptCanvas.toBuffer("image/png"));
    const receiptForm = new FormData();
    receiptForm.set("token", wrongAccountToken);
    receiptForm.set("stage", "paid");
    receiptForm.set("proofImage", new File([image], "receipt-fixture.png", { type: "image/png" }));
    const oldUrl = process.env.NEXT_PUBLIC_SUPABASE_URL, oldKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const originalFetch = global.fetch;
    let uploaded = false;
    try {
      process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:1";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "isolated-test-key";
      global.fetch = async (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        assert.match(url, /^http:\/\/127\.0\.0\.1:1\/storage\/v1\/object\/transaction-proofs\//);
        assert.equal(init?.method, "POST");
        uploaded = true;
        return Response.json({ Id: "fixture", Key: url.split("/object/")[1] });
      };
      const submitted = await submitPayment(new NextRequest("http://localhost:3000/api/pay", {
        method: "POST", headers: { origin: "http://localhost:3000" }, body: receiptForm,
      }));
      assert.equal(submitted.status, 200, await submitted.clone().text());
      assert.equal(uploaded, true);
    } finally {
      global.fetch = originalFetch;
      if (oldUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = oldUrl;
      if (oldKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = oldKey;
    }
    const reviewedMismatch = await prisma.submittedTransaction.findUniqueOrThrow({ where: { token: wrongAccountToken } });
    assert.equal(reviewedMismatch.approved, false);
    assert.equal(reviewedMismatch.claimedBankReference, null);
    assert.ok(reviewedMismatch.proof?.startsWith(wrongAccountToken + "/"));
    assert.equal((reviewedMismatch.receiptEvidence as { bankReference?: string })?.bankReference, crossBankRef);
    assert.equal(reviewedMismatch.paymentStatus, "NEEDS_REVIEW");
    assert.match(reviewedMismatch.paymentReviewReason ?? "", /different receiving account/);
    console.log("PASS: Paytm account validation, stored row evidence, and cross-account receipt review");

    console.log("All isolated PostgreSQL payment integration checks passed. No live database or API keys were used.");
  } finally { if (prisma) await prisma.$disconnect(); await database.stop(); }
}

main().catch(error => { console.error(error); process.exit(1); });
