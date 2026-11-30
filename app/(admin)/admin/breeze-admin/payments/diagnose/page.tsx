import { redirect } from "next/navigation";
import { requireBreezeAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import PaymentsDiagnoseClient, { type DiagnosticOrder } from "@/components/breeze-admin/PaymentsDiagnoseClient";

export const dynamic = "force-dynamic";

export default async function PaymentsDiagnosePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const auth = await requireBreezeAdmin();
  if (auth.authorized === false) {
    redirect("/admin/login");
  }

  const params = await searchParams;
  const account = await prisma.paymentAccount.findFirst({
    where: { active: true },
    orderBy: { createdAt: "desc" },
    select: { id: true, label: true, noteMatchingVerified: true },
  });

  const rows = account
    ? await prisma.submittedTransaction.findMany({
        where: {
          paymentAccountId: account.id,
          approved: false,
          rejected: false,
          paymentReference: { not: null },
          paymentUpiId: { not: null },
          paymentPayeeName: { not: null },
        },
        orderBy: { created_at: "desc" },
        take: 15,
        select: {
          token: true,
          name: true,
          amount: true,
          paymentReference: true,
          paymentStatus: true,
          paymentUpiId: true,
          paymentPayeeName: true,
          created_at: true,
        },
      })
    : [];

  const initialOrders: DiagnosticOrder[] = rows.map(row => ({
    token: row.token,
    name: row.name,
    amount: row.amount.toString(),
    paymentReference: row.paymentReference as string,
    paymentStatus: row.paymentStatus,
    paymentUpiId: row.paymentUpiId as string,
    paymentPayeeName: row.paymentPayeeName as string,
    createdAt: row.created_at.toISOString(),
  }));

  return (
    <PaymentsDiagnoseClient
      accountLabel={account?.label ?? null}
      noteMatchingVerified={account?.noteMatchingVerified ?? false}
      initialOrders={initialOrders}
      initialToken={params.token}
    />
  );
}
