import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createAdminClient } from "@/utils/supabase/admin";
import { detectReceiptImageType, isReversalDescription, paymentDateWindow, receiptConflict } from "@/lib/payments/core";
import { paymentAdmin, paymentError, PaymentError, tokenPattern } from "@/lib/payments/http";
import { readReceiptEvidence } from "@/lib/payments/ocr";
import type { ReceiptEvidence } from "@/lib/payments/receipt";
import type { StatementEvidence } from "@/lib/payments/paytm-statement";
import { compareReceiptRow, compareUpiId } from "@/lib/payments/receipt-comparison";

export const runtime = "nodejs";
export const maxDuration = 60;

async function obtainEvidence(proof: string) {
  const { data, error } = await createAdminClient().storage.from("transaction-proofs").download(proof);
  if (error || !data || data.size > 5 * 1024 * 1024) throw new PaymentError("The receipt could not be read.", 422);
  const bytes = Buffer.from(await data.arrayBuffer());
  if (!detectReceiptImageType(bytes)) throw new PaymentError("The receipt is not a readable JPEG, PNG or WebP image.", 422);
  return readReceiptEvidence(bytes).catch(() => null);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await paymentAdmin(req);
    if (auth.authorized === false) return auth.response;
    const { token } = z.object({ token: z.string().regex(tokenPattern) }).parse(await req.json());
    const order = await prisma.submittedTransaction.findUnique({ where: { token } });
    if (!order?.paymentAccountId || !order.proof?.startsWith(token + "/")) {
      throw new PaymentError("This order has no uploaded receipt or receiving account.", 404);
    }
    const receipt = (order.receiptEvidence as ReceiptEvidence | null) ?? await obtainEvidence(order.proof);
    const references = [...new Set([receipt?.bankReference, order.claimedBankReference].filter((ref): ref is string => Boolean(ref)))];
    const window = paymentDateWindow(order.created_at);
    const orderAmountPaise = order.amount * BigInt(100);
    const reviewed = { statement: { reviewed: true } };
    const select = {
      id: true, accountId: true, bankReference: true, bookedAt: true, amountPaise: true, direction: true,
      description: true, conflict: true, orderReferences: true, statementEvidence: true,
      account: { select: { bankName: true, accountLast4: true } },
      matchedOrder: { select: { token: true } },
    } as const;

    // Search the expected account before displaying exact references from a different account.
    const exactIdentifiers = [
      { bankReference: { in: references } },
      ...(order.paymentReference ? [{ orderReferences: { has: order.paymentReference } }] : []),
    ];
    const expected = await prisma.bankCredit.findMany({
      where: {
        ...reviewed,
        accountId: order.paymentAccountId,
        OR: exactIdentifiers,
      },
      select, orderBy: { id: "asc" }, take: 6,
    });
    const acrossAccounts = expected.length || (!references.length && !order.paymentReference) ? [] : await prisma.bankCredit.findMany({
      where: { ...reviewed, accountId: { not: order.paymentAccountId }, OR: exactIdentifiers },
      select, orderBy: { id: "asc" }, take: 6,
    });
    const exact = expected.length ? expected : acrossAccounts;
    const eligible = { ...reviewed, accountId: order.paymentAccountId, direction: "CREDIT", amountPaise: orderAmountPaise };
    const reportedDate = receipt?.date ? new Date(receipt.date + "T00:00:00Z") : null;
    const sameDay = exact.length || !reportedDate || reportedDate < window.gte || reportedDate > window.lte ? [] :
      await prisma.bankCredit.findMany({ where: { ...eligible, bookedAt: reportedDate }, select,
        orderBy: { id: "asc" }, take: 51 });
    const candidates = exact.length ? exact : sameDay.length ? sameDay.sort((a, b) => {
      const matchingTime = (row: typeof a) => Boolean(receipt?.time && (row.statementEvidence as StatementEvidence | null)?.time === receipt.time);
      return Number(matchingTime(b)) - Number(matchingTime(a));
    }) : await prisma.bankCredit.findMany({
      where: { ...eligible, bookedAt: window }, select, orderBy: [{ bookedAt: "desc" }, { id: "asc" }], take: 6,
    });

    return NextResponse.json({
      receipt,
      expectedRecipientUpi: compareUpiId(receipt?.recipientUpiId, order.paymentUpiId),
      receiptIssue: receiptConflict({ ...order, receiptEvidence: receipt }, order.claimedBankReference),
      referenceFound: exact.some(row => row.bankReference && references.includes(row.bankReference)),
      more: candidates.length > 5,
      candidates: candidates.slice(0, 5).map(row => {
        const date = row.bookedAt.toISOString().slice(0, 10);
        const amountPaise = row.amountPaise.toString();
        const statementEvidence = row.statementEvidence as StatementEvidence | null;
        const sameAccount = row.accountId === order.paymentAccountId;
        return {
          id: row.id, bankReference: row.bankReference, date, amountPaise, direction: row.direction,
          account: row.account.bankName + " ending " + row.account.accountLast4,
          sameAccount, statementEvidence,
          fields: compareReceiptRow(receipt, { ...row, date, amountPaise, statementEvidence }),
          review: !sameAccount || row.direction !== "CREDIT" || row.amountPaise !== orderAmountPaise ||
            row.bookedAt < window.gte || row.bookedAt > window.lte || row.conflict || isReversalDescription(row.description) ||
            Boolean(row.matchedOrder && row.matchedOrder.token !== token) ||
            Boolean(order.claimedBankReference && order.claimedBankReference !== row.bankReference),
        };
      }),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return paymentError(error);
  }
}
