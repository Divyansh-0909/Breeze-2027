import { moneyToPaise, orderReferences, statementDate } from "./core";
import { paymentTime } from "./receipt";
import type { StatementGrid } from "./statements";

type PdfItem = { str: string; transform: number[]; width: number; height: number };

export type StatementEvidence = {
  page: number;
  time: string | null;
  counterpartyName: string | null;
  counterpartyUpiId: string | null;
  bankName: string;
  accountSuffix: string;
  note: string | null;
  referenceBox: { left: number; bottom: number; right: number; top: number };
};

export const PAYTM_PDF_FORMAT = "PAYTM_PDF";
const HEADERS = ["Date", "Description", "Amount", "Direction", "Reference"];
const SHORT_DATE = /^(\d{1,2})\s+([A-Za-z]{3,9})$/;
const AMOUNT = /^([+-])\s*(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)$/i;
const REF = /^UPI Ref(?:erence)?(?:\s+(?:No\.?|Number))?\s*:\s*(\d{12})$/i;
const VPA = /UPI ID:\s*([\w.*+-]+@[\w.-]+)/i;
const PAYTM_HEADER = /\bPaytm Statement\b/i;

function labels(period: string) {
  const matches = [...period.matchAll(/\b(\d{1,2})\s+([A-Za-z]{3,9})\s*['’]?\s*(\d{4}|\d{2})\s*[-–—]\s*(\d{1,2})\s+([A-Za-z]{3,9})\s*['’]?\s*(\d{4}|\d{2})\b/g)];
  if (matches.length !== 1) throw new Error("The Paytm statement date range could not be read.");
  const [, a, b, c, d, e, f] = matches[0];
  const year = (value: string) => value.length === 2 ? "20" + value : value;
  const start = statementDate([a, b, year(c)].join(" "));
  const end = statementDate([d, e, year(f)].join(" "));
  if (end < start || end.getUTCFullYear() - start.getUTCFullYear() > 1) throw new Error("The Paytm statement has an unsupported date range.");
  return { start, end };
}

function bookingDate(short: string, period: ReturnType<typeof labels>) {
  const candidateYears = new Set([period.start.getUTCFullYear(), period.end.getUTCFullYear()]);
  const candidates = [...candidateYears].flatMap(year => {
    try { return [statementDate(short + " " + year)]; } catch { return []; }
  }).filter(date => date >= period.start && date <= period.end);
  if (candidates.length !== 1) throw new Error("A Paytm transaction date falls outside its statement period.");
  return candidates[0].toISOString().slice(0, 10);
}

function parsePage(items: PdfItem[], page: number, period: ReturnType<typeof labels>) {
  const header = items.find(item => /^Transaction Details$/i.test(item.str.trim()));
  if (!header) throw new Error("A Paytm statement page is missing recognizable transaction columns.");
  const [left, top] = header.transform.slice(4);
  const column = (label: string) => items.find(item => item.str.trim() === label && Math.abs(item.transform[5] - top) < 4)?.transform[4];
  const notesX = column("Notes & Tags"), bankX = column("Your Account"), amountX = column("Amount");
  if (notesX === undefined || bankX === undefined || amountX === undefined || !(left < notesX && notesX < bankX && bankX < amountX)) {
    throw new Error("A Paytm statement page is missing recognizable transaction columns.");
  }

  const below = items.filter(item => item.transform[5] < top - 8 && item.str.trim());
  const dates = below.filter(item => item.transform[4] < left - 4 && SHORT_DATE.test(item.str.trim())).sort((a, b) => b.transform[5] - a.transform[5]);
  const amountCells = below.filter(item => item.transform[4] >= amountX - 2 && AMOUNT.test(item.str.trim()));
  if (amountCells.length !== dates.length) throw new Error("Paytm transaction rows and signed amounts could not be aligned.");
  const usedReferences = new Set<PdfItem>();

  const parsed = dates.map((dateItem, i) => {
    const ceiling = dateItem.transform[5] + 4;
    const floor = i + 1 < dates.length ? dates[i + 1].transform[5] + 4 : Number.NEGATIVE_INFINITY;
    const row = below.filter(item => item.transform[5] <= ceiling && item.transform[5] > floor)
      .sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4]);
    const between = (start: number, end: number) => row.filter(item => item.transform[4] >= start - 2 && item.transform[4] < end - 2);
    const details = between(left, notesX);
    const references = details.filter(item => REF.test(item.str.trim()));
    const amounts = between(amountX, Infinity).map(item => AMOUNT.exec(item.str.trim())).filter(Boolean);
    const bank = between(bankX, amountX);
    const name = bank.find(item => /^[A-Za-z].+\s+-\s*$/.test(item.str.trim()))?.str.trim().replace(/\s+-\s*$/, "");
    const suffix = bank.find(item => /^\d{2,4}$/.test(item.str.trim()))?.str.trim();
    if (references.length !== 1 || amounts.length !== 1 || !name || !suffix) {
      throw new Error("A Paytm transaction row is missing a clear UPI reference, signed amount, or bank account.");
    }
    const reference = references[0];
    usedReferences.add(reference);
    const amount = amounts[0]!;
    const paise = moneyToPaise(amount[2]);
    if (paise === BigInt(0)) throw new Error("A Paytm transaction row has no payable amount.");
    const amountValue = String(paise / BigInt(100)) + "." + String(paise % BigInt(100)).padStart(2, "0");
    const direction = amount[1] === "+" ? "CREDIT" : "DEBIT";
    const referenceValue = REF.exec(reference.str.trim())![1];
    const detail = details.filter(item => item.transform[5] > reference.transform[5]).map(item => item.str.trim());
    const counterpartyEnd = detail.findIndex(line => /^UPI ID:/i.test(line));
    const counterparty = detail.slice(0, counterpartyEnd >= 0 ? counterpartyEnd : 1).join(" ");
    const partyName = counterparty.replace(/^(?:received from|paid to|money sent to|sent to|transferred to)\s+/i, "").trim() || null;
    const noteLines = between(notesX, bankX).filter(item => item.transform[5] >= reference.transform[5] - 3).map(item => item.str.trim());
    const noteStart = noteLines.findIndex(line => /^Note\s*:/i.test(line));
    const continuation = noteStart < 0 ? [] : noteLines.slice(noteStart + 1);
    const tagStart = continuation.findIndex(line => /^(?:tag\s*:|#)/i.test(line));
    const note = noteStart < 0 ? null : [
      noteLines[noteStart].replace(/^Note\s*:\s*/i, ""),
      ...continuation.slice(0, tagStart >= 0 ? tagStart : undefined),
    ].join(" ").trim() || null;
    // Only rejoin printed characters within this row's Notes column.
    const unwrapped = note?.replace(/\bB\s*Z\s*2\s*7(?:\s*[A-HJ-NP-Z2-9]){10}\b/gi, match => match.replace(/\s+/g, "")) ?? null;
    const orderCodes = orderReferences(unwrapped ?? "");
    const category = noteLines.filter(line => line.startsWith("#")).join(" ");
    const time = paymentTime(between(0, left).map(item => item.str).join(" "));
    const description = [counterparty || "UPI transaction", unwrapped, category].filter(Boolean).join(" ").slice(0, 3800);
    const [x, y] = reference.transform.slice(4);
    const metadata: StatementEvidence = {
      page, time, counterpartyName: partyName, counterpartyUpiId: VPA.exec(detail.join(" "))?.[1]?.toLowerCase() ?? null,
      bankName: name, accountSuffix: suffix, note: unwrapped,
      referenceBox: { left: x, bottom: y, right: x + reference.width, top: y + reference.height },
    };
    // Bank-side order codes must come from the note column, never the counterparty name or other cells.
    const safeDescription = description.replace(/\bBZ27[A-HJ-NP-Z2-9]{10}\b/gi, match =>
      orderCodes.includes(match.toUpperCase()) ? match : "[order code outside note]");
    return { row: [bookingDate(dateItem.str.trim(), period), safeDescription, amountValue, direction, referenceValue], metadata };
  });
  if (below.filter(item => REF.test(item.str.trim())).some(item => !usedReferences.has(item))) {
    throw new Error("A Paytm UPI reference could not be assigned to a transaction row.");
  }
  return parsed;
}

export async function paytmPdfGrid(data: Uint8Array, sourceText: string): Promise<StatementGrid | null> {
  if (!PAYTM_HEADER.test(sourceText)) return null;
  const period = labels(sourceText.slice(0, 1600));
  // Use the same PDF.js version and worker as pdf-parse.
  const { getDocument } = await import(/* webpackIgnore: true */ "pdfjs-dist/legacy/build/pdf.mjs");
  const loading = getDocument({ data, verbosity: 0 });
  try {
    const doc = await loading.promise;
    const rows: string[][] = [];
    const statementEvidence: StatementEvidence[] = [];
    for (let page = 1; page <= doc.numPages; page++) {
      const result = await (await doc.getPage(page)).getTextContent();
      for (const parsed of parsePage(result.items.filter(item => "str" in item), page, period)) {
        rows.push(parsed.row);
        statementEvidence.push(parsed.metadata);
      }
    }
    if (!rows.length) throw new Error("No Paytm transaction rows could be read.");
    return { headers: HEADERS, rows, statementEvidence, sourceText, format: PAYTM_PDF_FORMAT, warnings: [
      "Review dates, amounts, UPI references, notes, and the receiving account against the original Paytm statement before importing.",
    ] };
  } finally { await loading.destroy(); }
}

type ReceivingAccount = { id: string; bankName: string; accountLast4: string };

export function scopePaytmGrid(grid: StatementGrid, accountId: string, accounts: ReceivingAccount[]): StatementGrid {
  if (grid.format !== PAYTM_PDF_FORMAT) return grid;
  if (!grid.statementEvidence || grid.statementEvidence.length !== grid.rows.length) {
    throw new Error("The Paytm account details could not be verified. Upload the original statement again.");
  }
  const bankKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/(?:bank)?(?:limited|ltd)$/, "").replace(/bank$/, "");
  const selected = grid.statementEvidence.flatMap((entry, index) => {
    const matching = accounts.filter(account => bankKey(account.bankName) === bankKey(entry.bankName)
      && account.accountLast4.endsWith(entry.accountSuffix));
    if (!matching.some(account => account.id === accountId)) return [];
    if (matching.length !== 1) throw new Error("The masked account in this Paytm statement matches multiple receiving accounts. Verify the accounts before importing.");
    return [index];
  });
  if (!selected.length) throw new Error("This Paytm statement contains no transactions for the selected receiving account.");
  const excluded = grid.rows.length - selected.length;
  return excluded ? {
    ...grid,
    rows: selected.map(index => grid.rows[index]),
    statementEvidence: selected.map(index => grid.statementEvidence![index]),
    warnings: [...grid.warnings, "Skipped " + excluded + " transaction rows for other accounts."],
  } : grid;
}
