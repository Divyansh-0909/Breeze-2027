import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { paymentAdmin, paymentError, PaymentError } from "@/lib/payments/http";
import { isReversalDescription, sha256 } from "@/lib/payments/core";
import { csvGrid, pdfGrid, mapStatementRows, StatementGrid, suggestColumns, ColumnMap } from "@/lib/payments/statements";
import { commitStatement, draftStatementGrid } from "@/lib/payments/import";
import { PAYTM_PDF_FORMAT, scopePaytmGrid } from "@/lib/payments/paytm-statement";
import { jevReview } from "@/lib/payments/jev";

export const runtime = "nodejs";
export const maxDuration = 300;
const mappingSchema = z.object({ date: z.number().int(), description: z.number().int(), credit: z.number().int(), debit: z.number().int(), amount: z.number().int(), direction: z.number().int(), reference: z.number().int() });

const SAFE_EXTRACTION_MESSAGES = [
  "limited to 100 pages",
  "needs OCR",
  "Upload up to 10 scanned pages",
  "CSV",
  "row",
  "column",
  "UTF-8",
  "Paytm",
];

function safeExtractionErrorMessage(error: unknown) {
  const raw = error instanceof Error ? error.message : "";
  if (raw && SAFE_EXTRACTION_MESSAGES.some(token => raw.toLowerCase().includes(token.toLowerCase()))) {
    return raw;
  }
  console.error("Statement extraction failed:", raw || "Unknown error");
  return "Statement file could not be read. Check that it is an unencrypted PDF or valid CSV export.";
}

export async function POST(req: NextRequest) {
  try {
    const auth = await paymentAdmin(req); if (auth.authorized === false) return auth.response;
    if (req.headers.get("content-type")?.includes("multipart/form-data")) {
      const form = await req.formData(), file = form.get("file"), accountId = String(form.get("accountId") || "");
      if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024) throw new PaymentError("Upload a PDF or CSV statement no larger than 10 MB.");
      const account = await prisma.paymentAccount.findUnique({ where: { id: accountId } });
      if (!account) throw new PaymentError("Choose the receiving account first.");
      const data = new Uint8Array(await file.arrayBuffer());
      const isPdf = Buffer.from(data.slice(0, 5)).toString() === "%PDF-";
      if (!isPdf && !file.name.toLowerCase().endsWith(".csv")) throw new PaymentError("Only bank PDF or CSV exports are supported.");
      const fileHash = sha256(data);
      let grid: StatementGrid;
      try {
        grid = isPdf ? await pdfGrid(data) : csvGrid(new TextDecoder("utf-8", { fatal: true }).decode(data));
        if (grid.format === PAYTM_PDF_FORMAT) {
          const accounts = await prisma.paymentAccount.findMany({ select: { id: true, bankName: true, accountLast4: true } });
          grid = scopePaytmGrid(grid, accountId, accounts);
        }
      } catch (error) { throw new PaymentError(safeExtractionErrorMessage(error)); }
      if (grid.sourceText.length > 2000000) throw new PaymentError("Extracted statement text is too large. Split the statement into smaller files.");
      const extractedRows = { headers: grid.headers, rows: grid.rows, warnings: grid.warnings, ...(grid.statementEvidence ? { statementEvidence: grid.statementEvidence } : {}) };
      const draft = await prisma.bankStatement.upsert({ where: { accountId_fileHash: { accountId, fileHash } },
        create: { accountId, fileHash, filename: file.name.slice(0, 200), format: grid.format, extractedRows, sourceText: grid.sourceText, importedBy: auth.userId }, update: {},
      });
      if (!draft.reviewed && grid.format === PAYTM_PDF_FORMAT && draft.format !== grid.format) {
        await prisma.bankStatement.updateMany({ where: { id: draft.id, reviewed: false }, data: { format: grid.format, extractedRows, sourceText: grid.sourceText } });
      }
      return NextResponse.json({ statementId: draft.id, accountId, reviewed: draft.reviewed, headers: grid.headers, rows: grid.rows.slice(0, 100), rowCount: grid.rows.length, warnings: grid.warnings, sourceText: grid.sourceText, columns: suggestColumns(grid.headers), format: grid.format });
    }
    const body = z.object({ action: z.enum(["preview", "commit", "jev"]), statementId: z.string().min(1), columns: mappingSchema.optional(), dateOrder: z.enum(["DMY", "MDY"]).default("DMY"), correctedCsv: z.string().max(2000000).optional(), accountConfirmed: z.boolean().optional(), extractionConfirmed: z.boolean().optional(), rowIndex: z.number().int().min(0).max(14999).optional(), offset: z.number().int().min(0).max(14999).default(0) }).parse(await req.json());
    const statement = await prisma.bankStatement.findUnique({ where: { id: body.statementId } });
    if (!statement) throw new PaymentError("Statement preview not found.", 404);
    const grid = draftStatementGrid(statement, body.correctedCsv);
    if (body.action === "jev") {
      if (body.rowIndex === undefined || !grid.rows[body.rowIndex]) throw new PaymentError("Choose a statement row to inspect.");
      try {
        const row = grid.rows[body.rowIndex];
        const text = grid.format === PAYTM_PDF_FORMAT ? [row[0], row[2], row[3], isReversalDescription(row[1]) ? "UPI entry with a reversal indicator" : "UPI entry"].join(" | ") : row.join(" | ");
        const result = await jevReview(text);
        if (!result.enabled) {
          return NextResponse.json({ enabled: false, message: "Automated review notes are currently unavailable." });
        }
        return NextResponse.json({ enabled: true, classification: result.classification, confidence: result.confidence });
      } catch (error) {
        console.error("Statement row inspection failed:", error instanceof Error ? error.message : "Unknown error");
        throw new PaymentError("Automated row check is currently unavailable.", 503);
      }
    }
    if (!body.columns) throw new PaymentError("Map the statement columns first.");
    if (body.action === "preview") {
      const columns = grid.format === PAYTM_PDF_FORMAT ? suggestColumns(grid.headers) : body.columns as ColumnMap;
      const result = mapStatementRows(grid, columns, body.dateOrder);
      return NextResponse.json({ headers: grid.headers, columns, normalized: result.rows.slice(body.offset, body.offset + 100), offset: body.offset, transactionCount: result.rows.length, errors: result.errors.slice(0, 100), errorCount: result.errors.length, ignored: result.ignored });
    }
    return NextResponse.json(await commitStatement({ statementId: body.statementId, dateOrder: body.dateOrder, correctedCsv: body.correctedCsv, columns: body.columns as ColumnMap, accountConfirmed: Boolean(body.accountConfirmed), extractionConfirmed: Boolean(body.extractionConfirmed) }, auth.userId));
  } catch (error) { return paymentError(error); }
}
