import { moneyToPaise, orderReferences, receiptBankReference, statementDate } from "./core";

type ReceiptBox = { left: number; top: number; right: number; bottom: number };

export type ReceiptEvidence = {
  app: "Google Pay" | "Paytm" | null;
  status: "SUCCESS" | "FAILED" | "PENDING" | null;
  date: string | null;
  time: string | null;
  amountPaise: string | null;
  bankReference: string | null;
  appTransactionId: string | null;
  orderReference: string | null;
  payerName: string | null;
  payerUpiId: string | null;
  recipientName: string | null;
  recipientUpiId: string | null;
  payerBank: string | null;
  payerAccountSuffix: string | null;
  bankReferenceBox?: ReceiptBox;
  orderNoteBox?: ReceiptBox;
};

const UPI_ID = /(?:[\w.+*-]+)@[\w.-]+/i;
const DISPLAY_DATE = /\b(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})\b/;
const DISPLAY_TIME = /\b(\d{1,2}):(\d{2})\s*([AP]M)\b/i;

export function paymentTime(text: string): string | null {
  const match = DISPLAY_TIME.exec(text);
  if (!match) return null;
  const hour = Number(match[1]), minute = Number(match[2]);
  if (hour < 1 || hour > 12 || minute > 59) return null;
  return String(hour % 12 + (match[3].toUpperCase() === "PM" ? 12 : 0)).padStart(2, "0") + ":" + match[2];
}

function receiptParty(lines: string[], label: "From" | "To") {
  const prefix = new RegExp("^" + label + "(?:\\s*:\\s*|\\s+)", "i");
  const index = lines.findIndex(line => prefix.test(line) && (line.includes(":") || label === "From"));
  const fallback = index >= 0 ? index : lines.findIndex(line => prefix.test(line));
  if (fallback < 0) return { name: null, upiId: null };
  const name = lines[fallback].replace(prefix, "").split(/\s*\(/)[0].trim();
  const details = lines.slice(fallback + 1, fallback + 5);
  const end = details.findIndex(line => /^(?:To|From):|^(?:Google|UPI) transaction ID|^UPI Ref/i.test(line));
  const vpa = UPI_ID.exec(details.slice(0, end < 0 ? undefined : end).join(" "))?.[0] ?? null;
  const parts = name.split(/\s+/);
  const nameParts = parts[0]?.match(/^(?:mr|ms|mrs|miss)\.?$/i) ? parts.slice(1) : parts;
  const initials = (nameParts[0]?.[0] ?? "") + (nameParts.at(-2)?.[0] ?? "");
  const hasAvatarText = nameParts.length >= 3 && nameParts.at(-1)?.toUpperCase() === initials.toUpperCase();
  return { name: (hasAvatarText ? parts.slice(0, -1).join(" ") : name) || null,
    upiId: vpa?.toLowerCase().replace(/^[.+*-]{2,}/, prefix => "*".repeat(prefix.length)) ?? null };
}

export function extractReceiptEvidence(text: string): ReceiptEvidence {
  const lines = text.replace(/[•●]/g, "*").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const input = lines.join("\n");
  const dateLabel = DISPLAY_DATE.exec(input);
  let date: string | null = null;
  if (dateLabel) {
    try { date = statementDate(dateLabel[0]).toISOString().slice(0, 10); } catch { /* An invalid OCR date is unavailable. */ }
  }

  // A clearly labeled success, failure or pending state has to be visible on the receipt.
  const found = new Set<ReceiptEvidence["status"]>();
  if (/\b(?:payment failed|transaction failed|unsuccessful|declined)\b/i.test(input)) found.add("FAILED");
  if (/\b(?:payment pending|transaction pending|processing payment)\b/i.test(input)) found.add("PENDING");
  if (lines.some(line => /^(?:[^\w]*\s*)?(?:completed|money sent successfully|payment successful|paid successfully)[.!]?$/i.test(line))) found.add("SUCCESS");

  const amounts = new Set(
    [...input.matchAll(/(?:₹|INR\b|Rs\.?)\s*([\d,]+(?:\.\d{1,2})?)(?![\d.])/gi)]
      .flatMap(match => { try { return [moneyToPaise(match[1]).toString()]; } catch { return []; } }),
  );
  const notes = orderReferences(input);
  const payer = receiptParty(lines, "From"), recipient = receiptParty(lines, "To");
  const payerBank = lines.map(line => /^([A-Za-z][A-Za-z .&-]*\bBank)\s*[-:]?\s*(?:[*xX]+\s*)?(\d{2,4})\b/i.exec(line)).find(Boolean);
  const app = /Google transaction ID|on Google Pay/i.test(input) ? "Google Pay" :
    lines.some(line => /^paytm$/i.test(line)) || /Money Sent Successfully/i.test(input) ? "Paytm" : null;
  const appId = /(?:Google|Paytm) transaction ID\s*[:#]?\s*([A-Za-z0-9_-]{8,64})\b/i.exec(input)?.[1] ?? null;

  return {
    app, status: found.size === 1 ? [...found][0] : null,
    date, time: paymentTime(input),
    amountPaise: amounts.size === 1 && !amounts.has("0") ? [...amounts][0] : null,
    bankReference: receiptBankReference(input),
    appTransactionId: appId,
    orderReference: notes.length === 1 ? notes[0] : null,
    payerName: payer.name, payerUpiId: payer.upiId, recipientName: recipient.name, recipientUpiId: recipient.upiId,
    payerBank: payerBank?.[1].trim() ?? null, payerAccountSuffix: payerBank?.[2] ?? null,
  };
}
