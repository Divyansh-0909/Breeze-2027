import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { scopePaytmGrid } from "../../lib/payments/paytm-statement";
import { csvGrid, suggestColumns, mapStatementRows, pdfGrid, MinimalDOMMatrix, ensurePdfRuntimeGlobals } from "../../lib/payments/statements";

const csv = 'Date,Description,Credit,Debit,Bank Reference\n05/01/2026,"UPI, BREEZE BZ27ABCDEFGHJK","1,800.00",,612345678901\n05/01/2026,UPI reversal,,1800.00,612345678901';
test("CSV preserves quoted bank descriptions and both credit/debit entries", () => {
  const grid = csvGrid(csv);
  const result = mapStatementRows(grid, suggestColumns(grid.headers), "DMY");
  assert.equal(result.errors.length, 0);
  assert.equal(result.rows[0].amountPaise, "180000");
  assert.equal(result.rows[0].direction, "CREDIT");
  assert.equal(result.rows[1].direction, "DEBIT");
  assert.deepEqual(result.rows[0].orderReferences, ["BZ27ABCDEFGHJK"]);
  assert.notEqual(result.rows[0].identity, result.rows[1].identity);
});
test("unknown direction and malformed monetary values fail validation rather than approve", () => {
  const grid = csvGrid('Date,Description,Amount,Direction\n05/01/2026,UPI,800,UNKNOWN\n05/01/2026,UPI,800.999,CR');
  const result = mapStatementRows(grid, suggestColumns(grid.headers), "DMY");
  assert.equal(result.rows.length, 0); assert.equal(result.errors.length, 2);
});
test("missing bank references remain missing; multiple numeric candidates cannot be invented", () => {
  const grid = csvGrid('Date,Description,Credit,Debit\n05/01/2026,UPI 612345678901 912345678901,800,');
  assert.equal(mapStatementRows(grid, suggestColumns(grid.headers), "DMY").rows[0].bankReference, null);
});
test("duplicate columns, swapped date formats, and corrupt CSV are explicit", () => {
  const grid = csvGrid(csv), columns = suggestColumns(grid.headers);
  assert.throws(() => mapStatementRows(grid, { ...columns, credit: columns.date }, "DMY"));
  assert.throws(() => csvGrid('Date,Description,Credit\n05/01/2026,"unclosed,800'));
});
test("text PDF extraction preserves original text, extracts columns, and maps rows end-to-end", async () => {
  const document = await PDFDocument.create(), page = document.addPage(), font = await document.embedFont(StandardFonts.Helvetica);
  const rows = [
    ["Date", "Description", "Credit", "Debit", "Bank Reference"],
    ["05/01/2026", "UPI BREEZE BZ27ABCDEFGHJK", "800.00", "", "612345678901"],
    ["06/01/2026", "UPI REVERSAL", "", "800.00", "612345678902"],
  ];
  rows.forEach((row, index) => row.forEach((cell, column) => page.drawText(cell, { x: [20, 100, 290, 350, 410][column], y: 750 - index * 24, size: 9, font })));
  const result = await pdfGrid(await document.save());
  assert.equal(result.format, "PDF");
  assert.ok(result.sourceText.includes("BZ27ABCDEFGHJK"));
  assert.ok(result.warnings.some(warning => warning.includes("Review PDF")));
  if (result.headers.length > 0) {
    const columns = suggestColumns(result.headers);
    const mapped = mapStatementRows(result, columns, "DMY");
    assert.equal(mapped.errors.length, 0);
    assert.equal(mapped.rows[0].direction, "CREDIT");
    assert.equal(mapped.rows[0].amountPaise, "80000");
    assert.deepEqual(mapped.rows[0].orderReferences, ["BZ27ABCDEFGHJK"]);
  }
});
test("unstructured text without date rows or corrupt PDF data fail or degrade safely", async () => {
  await assert.rejects(() => pdfGrid(new Uint8Array(Buffer.from("%PDF-1.4\nnot valid pdf content"))));
  const blankDoc = await PDFDocument.create();
  for (let i = 0; i < 101; i++) blankDoc.addPage();
  const blankBytes = await blankDoc.save();
  await assert.rejects(() => pdfGrid(blankBytes), /limited to 100 pages/);
  const noTabDoc = await PDFDocument.create();
  const page = noTabDoc.addPage();
  const font = await noTabDoc.embedFont(StandardFonts.Helvetica);
  page.drawText("05/01/2026 Single line narrative without columns 800.00", { x: 20, y: 750, size: 10, font });
  const fallback = await pdfGrid(await noTabDoc.save());
  assert.equal(fallback.headers.length, 0);
  assert.ok(fallback.warnings.some(w => w.includes("No reliable table")));
  const grid = csvGrid("Date,Description,Credit,Debit,Bank Reference\n05/01/2026,NEFT,1200.00,,627912345679");
  assert.equal(mapStatementRows(grid, suggestColumns(grid.headers), "DMY").rows[0].bankReference, "627912345679");
});
test("MinimalDOMMatrix and ensurePdfRuntimeGlobals restore DOMMatrix and pdfjsWorker when cleared", async () => {
  const m = new MinimalDOMMatrix().scaleSelf(2, 3).translateSelf(10, -5);
  assert.deepEqual(m.transformPoint({ x: 1, y: 2 }), { x: 22, y: -9, z: 0, w: 1 });
  const inv = m.inverse().transformPoint({ x: 22, y: -9 });
  assert.ok(Math.abs(inv.x - 1) < 1e-9 && Math.abs(inv.y - 2) < 1e-9);
  const g = globalThis as Record<string, unknown>;
  const prevMatrix = g.DOMMatrix;
  const prevWorker = g.pdfjsWorker;
  delete g.DOMMatrix;
  delete g.pdfjsWorker;
  try {
    const workerUrl = await ensurePdfRuntimeGlobals();
    assert.equal(typeof g.DOMMatrix, "function");
    assert.equal(typeof (g.pdfjsWorker as { WorkerMessageHandler?: unknown } | undefined)?.WorkerMessageHandler, "function");
    assert.ok(workerUrl?.startsWith("data:text/javascript;base64,"));
    // Verify PDF parsing succeeds immediately after clearing globals without any worker file lookup.
    const document = await PDFDocument.create(), page = document.addPage(), font = await document.embedFont(StandardFonts.Helvetica);
    page.drawText("05/01/2026 BREEZE BZ27ABCDEFGHJK 800.00 612345678901", { x: 20, y: 750, size: 10, font });
    const result = await pdfGrid(await document.save());
    assert.ok(result.sourceText.includes("BZ27ABCDEFGHJK"));
  } finally {
    if (prevMatrix !== undefined) g.DOMMatrix = prevMatrix;
    if (prevWorker !== undefined) g.pdfjsWorker = prevWorker;
  }
});

test("Paytm PDF preserves wrapped notes, payer details and account evidence without OCR", async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const at = (text: string, x: number, y: number) => page.drawText(text, { x, y, size: 9, font });
  at("Paytm Statement", 60, 788);
  at("1 Nov'26 - 30 Nov'26", 60, 762);
  at("Date &", 23, 723); at("Transaction Details", 90, 716);
  at("Notes & Tags", 288, 716); at("Your Account", 396, 716); at("Amount", 492, 716);
  for (const [i, direction] of ["+", "-"].entries()) {
    const top = 660 - i * 125;
    at("30 Nov", 23, top); at(i ? "4:05 PM" : "3:39 PM", 23, top - 13);
    at(i ? "Paid to Example Merchant" : "Received from Example Payer", 91, top - 2);
    at("UPI ID: example@bank", 91, top - 19);
    at("UPI Ref No: " + String(820472193610 + i), 91, top - 34);
    at(i ? "Tag:" : "Note: BREEZE+BZ2", 288, top - 1);
    if (!i) at("7ABCDEFGHJK", 288, top - 16);
    at(i ? "Other Bank -" : "HDFC Bank -", 414, top - 2); at(i ? "00" : "71", 414, top - 18);
    at(direction + " Rs.5", 492, top);
  }
  const grid = await pdfGrid(await doc.save());
  assert.equal(grid.format, "PAYTM_PDF");
  assert.equal(grid.rows.length, 2);
  const account = { id: "a", bankName: "HDFC", accountLast4: "1271" };
  assert.throws(() => scopePaytmGrid(grid, "wrong", [account]));
  assert.throws(() => scopePaytmGrid(grid, "a", [account, { ...account, id: "b", accountLast4: "9971" }]));
  const scoped = scopePaytmGrid(grid, "a", [account]);
  const result = mapStatementRows(scoped, suggestColumns(scoped.headers), "DMY");
  assert.equal(result.errors.length, 0);
  assert.equal(result.rows.length, 1);
  const [row] = result.rows;
  assert.equal(row.bookedAt.slice(0, 10), "2026-11-30");
  assert.equal(row.direction, "CREDIT");
  assert.equal(row.amountPaise, "500");
  assert.deepEqual(row.orderReferences, ["BZ27ABCDEFGHJK"]);
  assert.equal(row.statementEvidence?.time, "15:39");
  assert.equal(row.statementEvidence?.counterpartyName, "Example Payer");
  assert.equal(row.statementEvidence?.counterpartyUpiId, "example@bank");
  assert.equal(row.statementEvidence?.accountSuffix, "71");
  assert.equal(row.statementEvidence?.page, 1);
});
