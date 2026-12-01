"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { FloatingAlertStack, FloatingStatusAlert } from "@/components/breeze-admin/AdminStatusStates";
import {
  OrderDetailsSheet,
  type CatalogEventItem,
  type CatalogMerchItem,
  type OrderDetailsRecord,
} from "@/components/breeze-admin/OrderDetailsSheet";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type TransactionTab = "pending" | "approved" | "rejected";

export type TransactionTableRow = OrderDetailsRecord & {
  created_at: Date;
};

type StatusAlertState = {
  variant: "success" | "warning" | "destructive";
  title: string;
  message: string;
};

export default function TransactionTable({
  pendingTransactions,
  approvedTransactions,
  rejectedTransactions,
  initialTab = "pending",
  eventMap,
  merchMap,
}: {
  pendingTransactions: TransactionTableRow[];
  approvedTransactions: TransactionTableRow[];
  rejectedTransactions: TransactionTableRow[];
  initialTab?: TransactionTab;
  eventMap: Map<string, CatalogEventItem>;
  merchMap: Map<string, CatalogMerchItem>;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TransactionTab>(initialTab);
  const [selectedToken, setSelectedToken] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [confirmApproveId, setConfirmApproveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusAlert, setStatusAlert] = useState<StatusAlertState | null>(null);

  const transactionsByTab: Record<TransactionTab, TransactionTableRow[]> = {
    pending: pendingTransactions,
    approved: approvedTransactions,
    rejected: rejectedTransactions,
  };
  const transactions = transactionsByTab[activeTab];
  const isApproved = activeTab === "approved";
  const isRejected = activeTab === "rejected";

  const selectedTransaction =
    [...pendingTransactions, ...approvedTransactions, ...rejectedTransactions].find(
      (item) => item.token === selectedToken
    ) ?? null;

  const tabs: {
    id: TransactionTab;
    label: string;
    count: number;
    badgeColor: string;
  }[] = [
    { id: "pending", label: "Pending", count: pendingTransactions.length, badgeColor: "#fbbf24" },
    { id: "approved", label: "Approved", count: approvedTransactions.length, badgeColor: "#34d399" },
    { id: "rejected", label: "Rejected", count: rejectedTransactions.length, badgeColor: "#f87171" },
  ];

  const emptyMessage: Record<TransactionTab, string> = {
    pending: "No pending transactions",
    approved: "No approved transactions yet",
    rejected: "No rejected transactions",
  };

  async function submitDecision(
    transactionId: string,
    status: "APPROVED" | "REJECTED",
    rejectionReason?: string
  ): Promise<boolean> {
    const isApprove = status === "APPROVED";
    try {
      if (isApprove) setApprovingId(transactionId);
      setBusy(true);
      setStatusAlert(null);

      const response = await fetch("/api/breeze-admin/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transactionId, status, rejectionReason }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof data?.error === "string" && data.error
            ? data.error
            : `Failed to ${isApprove ? "approve" : "reject"} transaction.`
        );
      }

      if (data.emailSent) {
        setStatusAlert({
          variant: "success",
          title: isApprove ? "Transaction Approved" : "Transaction Rejected",
          message: isApprove
            ? "Approval email sent successfully."
            : "Rejection notice email sent successfully.",
        });
      } else {
        setStatusAlert({
          variant: "warning",
          title: `${isApprove ? "Approved" : "Rejected"} (Email Failed)`,
          message: `Email error: ${data.emailError || "Unknown"}`,
        });
      }

      setConfirmApproveId(null);
      setSelectedToken(null);
      router.refresh();
      return true;
    } catch (error) {
      console.error("Error updating transaction:", error);
      setStatusAlert({
        variant: "destructive",
        title: isApprove ? "Approval failed" : "Rejection failed",
        message:
          error instanceof Error
            ? error.message
            : `Failed to ${isApprove ? "approve" : "reject"} transaction.`,
      });
      return false;
    } finally {
      setApprovingId(null);
      setBusy(false);
    }
  }

  async function retryEmail(token: string, kind: string) {
    try {
      setBusy(true);
      setStatusAlert(null);
      const response = await fetch("/api/breeze-admin/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "retryEmail", token, kind }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof data?.error === "string" && data.error
            ? data.error
            : "Could not resend email."
        );
      }
      setStatusAlert({
        variant: data.emailSent ? "success" : "warning",
        title: data.emailSent ? "Email sent" : "Email failed",
        message: data.emailSent
          ? "Confirmation email delivered."
          : data.emailError || "Could not send email.",
      });
      router.refresh();
    } catch (error) {
      setStatusAlert({
        variant: "destructive",
        title: "Resend failed",
        message: error instanceof Error ? error.message : "Could not resend email.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {statusAlert && (
        <FloatingAlertStack>
          <FloatingStatusAlert
            variant={statusAlert.variant}
            title={statusAlert.title}
            message={statusAlert.message}
            dismissLabel="Dismiss update"
            onDismiss={() => setStatusAlert(null)}
          />
        </FloatingAlertStack>
      )}

      {/* Tab switcher: Pending -> Approved -> Rejected */}
      <div
        className="admin-squircle-sm mb-4 grid w-full grid-cols-3 gap-1 p-1 sm:flex sm:w-fit sm:items-center sm:p-0.5"
        style={{ background: "#141414", border: "1px solid #1e1e1e" }}
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setSelectedToken(null);
              }}
              className="admin-squircle-sm flex w-full cursor-pointer items-center justify-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium transition-all duration-100 sm:w-auto sm:gap-2 sm:px-4 sm:text-[13px]"
              style={{
                background: isActive ? "#1e1e1e" : "transparent",
                color: isActive ? "#e5e5e5" : "#666",
              }}
            >
              {tab.label}
              <span
                className="rounded-full px-1.5 py-0.5 text-[11px]"
                style={{
                  background: isActive ? "#333" : "#1a1a1a",
                  color: isActive ? tab.badgeColor : "#555",
                }}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Transaction list */}
      {transactions.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16">
          <p className="text-[13px]" style={{ color: "#555" }}>
            {emptyMessage[activeTab]}
          </p>
        </div>
      ) : (
        <div className="admin-squircle-panel overflow-x-auto" style={{ border: "1px solid #1e1e1e" }}>
          <div className="min-w-[680px]">
            {/* Header */}
            <div
              className={`grid gap-3 px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider ${
                isRejected
                  ? "grid-cols-[1fr_1.5fr_1.5fr_1fr_0.8fr_80px_80px]"
                  : "grid-cols-[1fr_1.5fr_1.5fr_1fr_0.8fr]"
              }`}
              style={{
                background: "#141414",
                color: "#555",
                borderBottom: "1px solid #1e1e1e",
              }}
            >
              <div>Time</div>
              <div>Name</div>
              <div>Email</div>
              <div>{isApproved ? "Phone" : "Roll No."}</div>
              <div className="text-right">Amount</div>
              {isRejected && <div>Email</div>}
              {isRejected && <div>Actions</div>}
            </div>

            {/* Rows */}
            {transactions.map((transaction) => (
              <div
                key={`${activeTab}-${transaction.token}`}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedToken(transaction.token)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedToken(transaction.token);
                  }
                }}
                className={`grid cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors duration-75 hover:bg-[#141414] focus:bg-[#141414] focus:outline-none ${
                  isRejected
                    ? "grid-cols-[1fr_1.5fr_1.5fr_1fr_0.8fr_80px_80px]"
                    : "grid-cols-[1fr_1.5fr_1.5fr_1fr_0.8fr]"
                }`}
                style={{ borderBottom: "1px solid #1a1a1a" }}
              >
                <div className="text-[12px]" style={{ color: "#666" }} suppressHydrationWarning>
                  {new Date(transaction.created_at).toLocaleString()}
                </div>
                <div className="truncate text-[13px] font-medium" style={{ color: "#e5e5e5" }}>
                  {transaction.name}
                </div>
                <div className="truncate text-[13px]" style={{ color: "#888" }}>
                  {transaction.email}
                </div>
                <div className="truncate text-[13px]" style={{ color: "#888" }}>
                  {isApproved ? transaction.phone : transaction.address}
                </div>
                <div
                  className="text-right text-[13px] font-medium"
                  style={{ color: isApproved ? "#34d399" : "#e5e5e5" }}
                >
                  ₹{Number(transaction.amount).toLocaleString()}
                </div>
                {isRejected && (
                  <div>
                    <span
                      className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                      style={{
                        background: transaction.email_sent
                          ? "rgba(52,211,153,0.1)"
                          : "rgba(248,113,113,0.1)",
                        color: transaction.email_sent ? "#34d399" : "#f87171",
                        border: `1px solid ${
                          transaction.email_sent
                            ? "rgba(52,211,153,0.2)"
                            : "rgba(248,113,113,0.2)"
                        }`,
                      }}
                    >
                      {transaction.email_sent ? "Sent" : "Failed"}
                    </span>
                  </div>
                )}
                {isRejected && (
                  <div onClick={(event) => event.stopPropagation()}>
                    <button
                      type="button"
                      disabled={approvingId === transaction.token || busy}
                      onClick={(event) => {
                        event.stopPropagation();
                        setConfirmApproveId(transaction.token);
                      }}
                      className="admin-squircle-xs flex cursor-pointer items-center gap-1 px-2 py-1 text-[11px] font-medium transition-colors duration-100"
                      style={{
                        background: "rgba(52,211,153,0.1)",
                        color: "#34d399",
                        border: "1px solid rgba(52,211,153,0.2)",
                      }}
                    >
                      <Check size={12} />
                      {approvingId === transaction.token ? "…" : "Approve"}
                    </button>

                    {/* Confirm dialog for quick row approval */}
                    {confirmApproveId === transaction.token && (
                      <Dialog
                        open
                        onOpenChange={(open) => {
                          if (!open) setConfirmApproveId(null);
                        }}
                      >
                        <DialogContent
                          className="max-w-[440px] gap-0 p-0"
                          style={{
                            background: "#141414",
                            border: "1px solid #1e1e1e",
                            color: "#e5e5e5",
                          }}
                        >
                          <DialogHeader
                            className="px-5 py-4"
                            style={{ borderBottom: "1px solid #1e1e1e" }}
                          >
                            <DialogTitle className="text-[15px] font-semibold" style={{ color: "#e5e5e5" }}>
                              Confirm Approval
                            </DialogTitle>
                            <DialogDescription className="mt-1 text-[12px]" style={{ color: "#666" }}>
                              Approve this transaction and send confirmation email?
                            </DialogDescription>
                          </DialogHeader>
                          <div className="space-y-2 p-5">
                            {[
                              ["Name", transaction.name],
                              ["Email", transaction.email],
                              ["Amount", `₹${Number(transaction.amount).toLocaleString()}`],
                              ["Roll No.", transaction.address || "—"],
                            ].map(([label, value]) => (
                              <div key={label} className="flex justify-between text-[13px]">
                                <span style={{ color: "#666" }}>{label}</span>
                                <span style={{ color: "#e5e5e5" }}>{value}</span>
                              </div>
                            ))}
                          </div>
                          <DialogFooter
                            className="gap-2 px-5 py-3"
                            style={{ borderTop: "1px solid #1e1e1e" }}
                          >
                            <Button
                              onClick={() => setConfirmApproveId(null)}
                              className="admin-squircle-sm h-8 cursor-pointer text-[13px] font-medium"
                              style={{
                                background: "transparent",
                                border: "1px solid #262626",
                                color: "#888",
                              }}
                            >
                              Cancel
                            </Button>
                            <Button
                              onClick={() =>
                                void submitDecision(transaction.token, "APPROVED")
                              }
                              disabled={approvingId === transaction.token}
                              className="admin-squircle-sm h-8 cursor-pointer text-[13px] font-medium"
                              style={{ background: "#e5e5e5", color: "#0a0a0a" }}
                            >
                              {approvingId === transaction.token ? "Approving…" : "Approve"}
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Slide-over details sheet shared with Payments queue */}
      <OrderDetailsSheet
        order={selectedTransaction}
        onClose={() => setSelectedToken(null)}
        busy={busy}
        eventMap={eventMap}
        merchMap={merchMap}
        onRetryEmail={retryEmail}
        onApprove={(token) => submitDecision(token, "APPROVED").then(() => undefined)}
        onReject={(token, reason) => submitDecision(token, "REJECTED", reason)}
      />
    </div>
  );
}
