import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { newPaymentReference } from "@/lib/payments/core";
import { paymentAdmin, paymentError, PaymentError } from "@/lib/payments/http";

export async function POST(req: NextRequest) {
  try {
    const auth = await paymentAdmin(req);
    if (auth.authorized === false) return auth.response;

    const account = await prisma.paymentAccount.findFirst({
      where: { active: true },
      orderBy: { createdAt: "desc" },
    });
    if (!account) {
      throw new PaymentError("No active receiving PaymentAccount is configured.", 404);
    }

    const testEvent = await prisma.eventItem.findFirst({
      where: { registration_open: true, event_price: 5 },
      orderBy: { created_at: "desc" },
    });

    const token = randomBytes(32).toString("hex");
    const shortId = randomBytes(4).toString("hex");
    const reference = newPaymentReference();
    const cart = testEvent ? { [testEvent.id]: { SINGLE: 1 } } : {};
    const pricingSnapshot = testEvent ? { [testEvent.id]: { SINGLE: 5 } } : undefined;
    const email = `diag-${shortId}@example.test`;

    const order = await prisma.$transaction(async tx => {
      await tx.pendingTransaction.create({
        data: {
          id: token,
          amount: BigInt(5),
          cart,
          pricingSnapshot,
          accommodation: [],
          accommodation_price: BigInt(0),
          paymentReference: reference,
          paymentAccountId: account.id,
          paymentUpiId: account.upiId,
          paymentPayeeName: account.payeeName,
        },
      });
      const created = await tx.submittedTransaction.create({
        data: {
          token,
          name: `[TEST] Diagnose ${shortId}`,
          email,
          phone: "9000000000",
          address: `DIAG-${shortId}`,
          student_details: "[TEST] Diagnostic Order",
          amount: BigInt(5),
          cart,
          pricingSnapshot,
          accommodation: [],
          accommodation_price: BigInt(0),
          paymentReference: reference,
          paymentAccountId: account.id,
          paymentUpiId: account.upiId,
          paymentPayeeName: account.payeeName,
          paymentStatus: "AWAITING_PAYMENT",
        },
      });
      await tx.paymentAudit.create({
        data: {
          token,
          action: "ORDER_PREPARED",
          actor: `DIAGNOSE:${auth.userId}`,
          details: { reference, accountId: account.id, amount: "5" },
        },
      });
      return created;
    });

    return NextResponse.json(
      {
        order: {
          token: order.token,
          name: order.name,
          amount: order.amount.toString(),
          paymentReference: order.paymentReference,
          paymentStatus: order.paymentStatus,
          paymentUpiId: order.paymentUpiId,
          paymentPayeeName: order.paymentPayeeName,
          createdAt: order.created_at.toISOString(),
        },
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return paymentError(error);
  }
}
