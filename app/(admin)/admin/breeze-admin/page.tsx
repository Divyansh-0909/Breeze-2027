import { prisma } from "@/lib/prisma";
import { reviewLabelsFor } from "@/lib/payments/review-labels";
import TransactionTable, { type TransactionTab } from "./transaction-table";
import { DatabaseConnectingAlert } from "@/components/breeze-admin/AdminStatusStates";

function parseInitialTab(tab?: string): TransactionTab {
  if (tab === "approved" || tab === "rejected") return tab;
  return "pending";
}

export default async function Page({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  try {
    const resolvedSearchParams = searchParams ? await searchParams : undefined;
    const initialTab = parseInitialTab(resolvedSearchParams?.tab);
    const transactionInclude = {
      paymentAccount: { select: { label: true } },
      paymentEmails: { select: { kind: true, status: true, attempts: true } },
      paymentAudits: {
        orderBy: { createdAt: "desc" as const },
        take: 5,
        select: { action: true, createdAt: true },
      },
    };

    const [
      merchItemsArray,
      eventItemsArray,
      pendingTransactions,
      approvedTransactions,
      rejectedTransactions,
    ] = await Promise.all([
      prisma.merchItem.findMany(),
      prisma.eventItem.findMany(),
      prisma.submittedTransaction.findMany({
        where: {
          approved: false,
          rejected: false,
        },
        orderBy: { created_at: "desc" },
        include: transactionInclude,
      }),
      prisma.submittedTransaction.findMany({
        where: { approved: true },
        orderBy: { created_at: "desc" },
        include: transactionInclude,
      }),
      prisma.submittedTransaction.findMany({
        where: { rejected: true },
        orderBy: { created_at: "desc" },
        include: transactionInclude,
      }),
    ]);

    const jevLabels = await reviewLabelsFor([
      ...pendingTransactions,
      ...approvedTransactions,
      ...rejectedTransactions,
    ]).catch(() => new Map());

    const withLabels = <T extends { token: string }>(items: T[]) =>
      items.map((item) => ({
        ...item,
        jevLabels: jevLabels.get(item.token) || [],
      }));

    const pendingWithLabels = withLabels(pendingTransactions);
    const approvedWithLabels = withLabels(approvedTransactions);
    const rejectedWithLabels = withLabels(rejectedTransactions);

    const merchItems = new Map(
      merchItemsArray.map((item) => {
        const { id, ...rest } = item;
        return [id, rest];
      })
    );

    const eventItems = new Map(
      eventItemsArray.map((item) => {
        const { id, ...rest } = item;
        return [id, rest];
      })
    );

    const totalRevenue = approvedTransactions.reduce(
      (sum, t) => sum + Number(t.amount),
      0
    );

    return (
      <div className="px-3 py-4 sm:px-8 sm:py-6 max-w-[1200px]">
        {/* Header */}
        <div className="mb-4 sm:mb-6">
          <h1 className="text-[18px] font-semibold tracking-[-0.02em]" style={{ color: '#e5e5e5' }}>
            Transactions
          </h1>
          <p className="text-[13px] mt-0.5" style={{ color: '#666' }}>
            Review and manage approved, pending, and rejected transactions
          </p>
        </div>

        {/* Stats */}
        <div className="admin-squircle-card flex flex-wrap items-center gap-4 sm:gap-6 mb-4 sm:mb-6 px-3 py-2.5 sm:px-4 sm:py-3" style={{ background: '#141414', border: '1px solid #1e1e1e' }}>
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider" style={{ color: '#555' }}>Approved</p>
            <p className="text-[20px] font-semibold" style={{ color: '#34d399' }}>{approvedTransactions.length}</p>
          </div>
          <div className="w-px h-8" style={{ background: '#1e1e1e' }} />
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider" style={{ color: '#555' }}>Pending</p>
            <p className="text-[20px] font-semibold" style={{ color: '#fbbf24' }}>{pendingTransactions.length}</p>
          </div>
          <div className="w-px h-8" style={{ background: '#1e1e1e' }} />
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider" style={{ color: '#555' }}>Rejected</p>
            <p className="text-[20px] font-semibold" style={{ color: '#f87171' }}>{rejectedTransactions.length}</p>
          </div>
          <div className="w-px h-8" style={{ background: '#1e1e1e' }} />
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider" style={{ color: '#555' }}>Total Revenue</p>
            <p className="text-[20px] font-semibold" style={{ color: '#34d399' }}>₹{totalRevenue.toLocaleString()}</p>
          </div>
        </div>

        {/* Tabs */}
        <TransactionTable
          pendingTransactions={pendingWithLabels}
          approvedTransactions={approvedWithLabels}
          rejectedTransactions={rejectedWithLabels}
          initialTab={initialTab}
          eventMap={eventItems}
          merchMap={merchItems}
        />
      </div>
    );
  } catch (error) {
    console.error("Error loading transactions:", error);
    return <DatabaseConnectingAlert retryHref="/admin/breeze-admin" />;
  }
}

export const dynamic = "force-dynamic";
