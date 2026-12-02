import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { paymentAdmin, paymentError } from "@/lib/payments/http";
import { reconcileAccount } from "@/lib/payments/service";
import { deliverPaymentEmail, drainPaymentEmails } from "@/lib/payments/email";
import { jevConfigured } from "@/lib/payments/jev";
import { labelReviewCredits, reviewLabelsFor } from "@/lib/payments/review-labels";

export const maxDuration = 300;
export async function GET(req: NextRequest) {
  try {
    const auth = await paymentAdmin(req); if (auth.authorized === false) return auth.response;
    const accountId = req.nextUrl.searchParams.get("accountId") || undefined;
    const orders = await prisma.submittedTransaction.findMany({ where: { ...(accountId ? { paymentAccountId: accountId } : {}) }, orderBy: { created_at: "desc" }, take: 100, include: {
      paymentAccount: { select: { label: true } }, paymentEmails: { select: { kind: true, status: true, attempts: true } },
      paymentAudits: { orderBy: { createdAt: "desc" }, take: 5, select: { action: true, actor: true, createdAt: true, details: true } },
    } });
    const statements = await prisma.bankStatement.findMany({ where: { ...(accountId ? { accountId } : {}) }, take: 30, orderBy: { importedAt: "desc" }, select: { id: true, filename: true, format: true, reviewed: true, importedAt: true, account: { select: { label: true } } } });
    const jevLabels = await reviewLabelsFor(orders);
    let aiConfigured = false;
    try {
      aiConfigured = jevConfigured();
    } catch {
      aiConfigured = false;
    }
    return NextResponse.json(
      {
        orders: orders.map(order => ({
          ...order,
          receiptEvidence: undefined,
          amount: order.amount.toString(),
          accommodation_price: order.accommodation_price.toString(),
          jevLabels: (jevLabels.get(order.token) || []).map(({ label, confidence, bankReference }) => ({
            label,
            confidence,
            bankReference,
          })),
        })),
        statements,
        jevConfigured: aiConfigured,
        jevModel: null,
        jevMessage: aiConfigured ? null : "Automated review notes are currently unavailable.",
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) { return paymentError(error); }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await paymentAdmin(req); if (auth.authorized === false) return auth.response;
    const body = z.discriminatedUnion("action", [
      z.object({ action: z.literal("reconcile"), accountId: z.string().min(1), afterToken: z.string().optional() }),
      z.object({ action: z.literal("emails") }),
      z.object({ action: z.literal("retryEmail"), token: z.string().min(1), kind: z.enum(["APPROVED", "PREPARED", "REJECTED"]) }),
    ]).parse(await req.json());
    if (body.action === "reconcile") {
      const result = await reconcileAccount(body.accountId, auth.userId, body.afterToken);
      // Once the last batch is matched, add advisory review notes. Never leak upstream provider details to UI.
      let jev: { labelled: number; unavailable?: boolean } | undefined;
      if (!result.hasMore) {
        try {
          const labelResult = await labelReviewCredits(body.accountId);
          if (labelResult.error) {
            console.error("Review credit labeling paused:", labelResult.error);
          }
          jev = { labelled: labelResult.labelled, unavailable: Boolean(labelResult.error) };
        } catch (err) {
          console.error("Review credit labeling failed:", err instanceof Error ? err.message : "Unknown error");
          jev = { labelled: 0, unavailable: true };
        }
      }
      return NextResponse.json({ ...result, jev });
    }
    if (body.action === "emails") return NextResponse.json(await drainPaymentEmails());
    return NextResponse.json(await deliverPaymentEmail(body.token, body.kind));
  } catch (error) { return paymentError(error); }
}
