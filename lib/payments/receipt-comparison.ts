import type { ReceiptEvidence } from "./receipt";
import type { StatementEvidence } from "./paytm-statement";

export type Comparison = "Match" | "Different" | "Partial match" | "Unavailable";

function compare(a?: string | null, b?: string | null, normalize: (value: string) => string = value => value): Comparison {
  if (!a || !b) return "Unavailable";
  return normalize(a) === normalize(b) ? "Match" : "Different";
}

const personName = (value: string) => value.normalize("NFKC").toLowerCase().replace(/^(?:mr|mrs|ms|miss|shri)\b\.?\s*/i, "")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function compareUpiId(a?: string | null, b?: string | null): Comparison {
  if (!a || !b) return "Unavailable";
  const [leftUser, leftDomain] = a.toLowerCase().split("@");
  const [rightUser, rightDomain] = b.toLowerCase().split("@");
  if (!leftUser || !rightUser || !leftDomain || !rightDomain) return "Unavailable";
  if (leftDomain !== rightDomain) return "Different";

  const leftMasked = leftUser.includes("*"), rightMasked = rightUser.includes("*");
  if (!leftMasked && !rightMasked) return compare(leftUser, rightUser);
  if (leftMasked && rightMasked) return "Unavailable";
  const mask = leftMasked ? leftUser : rightUser;
  const value = leftMasked ? rightUser : leftUser;
  const portions = mask.split(/\*+/);
  if (portions.length !== 2 || portions[0].length + portions[1].length < 3) return "Unavailable";
  const [prefix, suffix] = portions;
  return value.length >= prefix.length + suffix.length && value.startsWith(prefix) && value.endsWith(suffix) ? "Partial match" : "Different";
}

export function compareReceiptRow(receipt: ReceiptEvidence | null, row: {
  date: string; amountPaise: string; bankReference: string | null; orderReferences: string[];
  statementEvidence: StatementEvidence | null;
}) {
  const statement = row.statementEvidence;
  return {
    "UPI reference": compare(receipt?.bankReference, row.bankReference),
    "Amount": compare(receipt?.amountPaise, row.amountPaise),
    "Date": compare(receipt?.date, row.date),
    "Time": compare(receipt?.time, statement?.time),
    "Payer name": compare(receipt?.payerName, statement?.counterpartyName, personName),
    "Payer UPI ID": compareUpiId(receipt?.payerUpiId, statement?.counterpartyUpiId),
    "Breeze note": receipt?.orderReference && row.orderReferences.length
      ? row.orderReferences.includes(receipt.orderReference) ? "Match" : "Different"
      : "Unavailable",
  } satisfies Record<string, Comparison>;
}
