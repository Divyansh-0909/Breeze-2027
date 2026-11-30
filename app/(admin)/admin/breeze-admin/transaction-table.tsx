"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { SubmittedTransaction } from "@prisma/client";
import TransactionVerify from "@/components/breeze-admin/transaction-verify";
import { Button } from "@/components/ui/button";
import { AlertCircle, AlertTriangle, Check, CheckCircle2, X } from "lucide-react";
import { useState } from "react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";

export type TransactionTab = "approved" | "pending" | "rejected";

export default function TransactionTable({
  pendingTransactions,
  approvedTransactions,
  rejectedTransactions,
  initialTab = "approved",
  eventMap,
  merchMap,
}: {
  pendingTransactions: SubmittedTransaction[];
  approvedTransactions: SubmittedTransaction[];
  rejectedTransactions: SubmittedTransaction[];
  initialTab?: TransactionTab;
  eventMap: Map<
    string,
    {
      created_at: Date;
      event_name: string;
      event_description: string;
      event_price: number;
      event_pair_price: number | null;
      event_org: string | null;
      event_venue: string | null;
      event_date: string | null;
    }
  >;
  merchMap: Map<
    string,
    {
      created_at: Date;
      product_name: string;
      product_price: number;
      product_description: string;
    }
  >;
}) {
  const [activeTab, setActiveTab] = useState<TransactionTab>(initialTab);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [confirmApproveId, setConfirmApproveId] = useState<string | null>(null);
  const [statusAlert, setStatusAlert] = useState<{
    variant: "success" | "warning" | "destructive";
    title: string;
    message: string;
  } | null>(null);

  const transactionsByTab: Record<TransactionTab, SubmittedTransaction[]> = {
    pending: pendingTransactions,
    approved: approvedTransactions,
    rejected: rejectedTransactions,
  };
  const transactions = transactionsByTab[activeTab];
  const showActions = activeTab === "pending";
  const isApproved = activeTab === "approved";
  const isRejected = activeTab === "rejected";

  const tabs: {
    id: TransactionTab;
    label: string;
    count: number;
    badgeColor: string;
  }[] = [
    { id: "approved", label: "Approved", count: approvedTransactions.length, badgeColor: "#34d399" },
    { id: "pending", label: "Pending", count: pendingTransactions.length, badgeColor: "#fbbf24" },
    { id: "rejected", label: "Rejected", count: rejectedTransactions.length, badgeColor: "#f87171" },
  ];

  const emptyMessage: Record<TransactionTab, string> = {
    pending: "No pending transactions",
    approved: "No approved transactions yet",
    rejected: "No rejected transactions",
  };

  const dialogTitle: Record<TransactionTab, string> = {
    pending: "Transaction Details",
    approved: "Approved Transaction",
    rejected: "Rejected Transaction",
  };

  const handleQuickApprove = async (transactionId: string) => {
    try {
      setApprovingId(transactionId);
      setStatusAlert(null);
      const response = await fetch("/api/breeze-admin/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transactionId, status: "APPROVED" }),
      });

      if (!response.ok) throw new Error("Failed to approve transaction");

      const data = await response.json();
      if (data.emailSent) {
        setStatusAlert({
          variant: "success",
          title: "Transaction Approved",
          message: "Approval email sent successfully.",
        });
      } else {
        setStatusAlert({
          variant: "warning",
          title: "Approved (Email Failed)",
          message: `Email error: ${data.emailError || "Unknown"}`,
        });
      }
      setTimeout(() => window.location.reload(), 1500);
    } catch (error) {
      console.error("Error approving transaction:", error);
      setStatusAlert({
        variant: "destructive",
        title: "Approval failed",
        message: "Failed to approve transaction.",
      });
      setApprovingId(null);
    }
    setConfirmApproveId(null);
  };

  return (
    <div>
      {statusAlert && (
        <Alert variant={statusAlert.variant} className="mb-4">
          {statusAlert.variant === "success" ? (
            <CheckCircle2 />
          ) : statusAlert.variant === "warning" ? (
            <AlertTriangle />
          ) : (
            <AlertCircle />
          )}
          <AlertTitle>{statusAlert.title}</AlertTitle>
          <AlertDescription>{statusAlert.message}</AlertDescription>
          <AlertAction>
            <button type="button" aria-label="Dismiss update" onClick={() => setStatusAlert(null)} className="admin-squircle-xs p-1 opacity-75 hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </AlertAction>
        </Alert>
      )}
      {/* Tab switcher */}
      <div className="admin-squircle-sm flex items-center gap-1 mb-4 p-0.5 w-fit" style={{ background: '#141414', border: '1px solid #1e1e1e' }}>
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className="admin-squircle-sm flex items-center gap-2 px-4 py-1.5 text-[13px] font-medium transition-all duration-100 cursor-pointer"
              style={{
                background: isActive ? '#1e1e1e' : 'transparent',
                color: isActive ? '#e5e5e5' : '#666',
              }}
            >
              {tab.label}
              <span
                className="text-[11px] px-1.5 py-0.5 rounded-full"
                style={{
                  background: isActive ? '#333' : '#1a1a1a',
                  color: isActive ? tab.badgeColor : '#555',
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
          <p className="text-[13px]" style={{ color: '#555' }}>
            {emptyMessage[activeTab]}
          </p>
        </div>
      ) : (
        <div className="admin-squircle-panel overflow-hidden" style={{ border: '1px solid #1e1e1e' }}>
          {/* Header */}
          <div className={`grid gap-3 px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider ${isRejected ? 'grid-cols-[1fr_1.5fr_1.5fr_1fr_0.8fr_80px_80px]' : 'grid-cols-[1fr_1.5fr_1.5fr_1fr_0.8fr]'}`} style={{ background: '#141414', color: '#555', borderBottom: '1px solid #1e1e1e' }}>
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
            <Dialog key={`${activeTab}-${transaction.token}`}>
              <DialogTrigger asChild>
                <div
                  className={`grid gap-3 px-4 py-3 items-center cursor-pointer transition-colors duration-75 ${isRejected ? 'grid-cols-[1fr_1.5fr_1.5fr_1fr_0.8fr_80px_80px]' : 'grid-cols-[1fr_1.5fr_1.5fr_1fr_0.8fr]'}`}
                  style={{ borderBottom: '1px solid #1a1a1a' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = '#141414'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <div className="text-[12px]" style={{ color: '#666' }}>
                    {transaction.created_at.toLocaleString()}
                  </div>
                  <div className="text-[13px] font-medium truncate" style={{ color: '#e5e5e5' }}>
                    {transaction.name}
                  </div>
                  <div className="text-[13px] truncate" style={{ color: '#888' }}>
                    {transaction.email}
                  </div>
                  <div className="text-[13px] truncate" style={{ color: '#888' }}>
                    {isApproved ? transaction.phone : transaction.address}
                  </div>
                  <div className="text-[13px] font-medium text-right" style={{ color: isApproved ? '#34d399' : '#e5e5e5' }}>
                    ₹{Number(transaction.amount).toLocaleString()}
                  </div>
                  {isRejected && (
                    <div>
                      <span className="text-[11px] px-2 py-0.5 rounded-full font-medium" style={{
                        background: (transaction as any).email_sent ? 'rgba(52,211,153,0.1)' : 'rgba(248,113,113,0.1)',
                        color: (transaction as any).email_sent ? '#34d399' : '#f87171',
                        border: `1px solid ${(transaction as any).email_sent ? 'rgba(52,211,153,0.2)' : 'rgba(248,113,113,0.2)'}`,
                      }}>
                        {(transaction as any).email_sent ? "Sent" : "Failed"}
                      </span>
                    </div>
                  )}
                  {isRejected && (
                    <div onClick={(e) => e.stopPropagation()}>
                      <button
                        disabled={approvingId === transaction.token}
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmApproveId(transaction.token);
                        }}
                        className="admin-squircle-xs flex items-center gap-1 px-2 py-1 text-[11px] font-medium transition-colors duration-100 cursor-pointer"
                        style={{ background: 'rgba(52,211,153,0.1)', color: '#34d399', border: '1px solid rgba(52,211,153,0.2)' }}
                      >
                        <Check size={12} />
                        {approvingId === transaction.token ? "…" : "Approve"}
                      </button>

                      {/* Confirm dialog */}
                      {confirmApproveId === transaction.token && (
                        <Dialog open onOpenChange={(open) => { if (!open) setConfirmApproveId(null); }}>
                          <DialogContent className="max-w-[440px] p-0 gap-0" style={{ background: '#141414', border: '1px solid #1e1e1e', color: '#e5e5e5' }}>
                            <DialogHeader className="px-5 py-4" style={{ borderBottom: '1px solid #1e1e1e' }}>
                              <DialogTitle className="text-[15px] font-semibold" style={{ color: '#e5e5e5' }}>Confirm Approval</DialogTitle>
                              <DialogDescription className="text-[12px] mt-1" style={{ color: '#666' }}>
                                Approve this transaction and send confirmation email?
                              </DialogDescription>
                            </DialogHeader>
                            <div className="p-5 space-y-2">
                              {[
                                ["Name", transaction.name],
                                ["Email", transaction.email],
                                ["Amount", `₹${Number(transaction.amount).toLocaleString()}`],
                                ["Roll No.", transaction.address],
                              ].map(([label, value]) => (
                                <div key={label} className="flex justify-between text-[13px]">
                                  <span style={{ color: '#666' }}>{label}</span>
                                  <span style={{ color: '#e5e5e5' }}>{value}</span>
                                </div>
                              ))}
                            </div>
                            <DialogFooter className="px-5 py-3 gap-2" style={{ borderTop: '1px solid #1e1e1e' }}>
                              <Button onClick={() => setConfirmApproveId(null)} className="admin-squircle-sm h-8 text-[13px] font-medium cursor-pointer" style={{ background: 'transparent', border: '1px solid #262626', color: '#888' }}>
                                Cancel
                              </Button>
                              <Button onClick={() => handleQuickApprove(transaction.token)} disabled={approvingId === transaction.token} className="admin-squircle-sm h-8 text-[13px] font-medium cursor-pointer" style={{ background: '#e5e5e5', color: '#0a0a0a' }}>
                                {approvingId === transaction.token ? "Approving…" : "Approve"}
                              </Button>
                            </DialogFooter>
                          </DialogContent>
                        </Dialog>
                      )}
                    </div>
                  )}
                </div>
              </DialogTrigger>

              {/* Transaction detail dialog */}
              <DialogContent className="admin-squircle-panel max-w-4xl w-11/12 max-h-[90vh] overflow-y-auto p-0 gap-0" style={{ background: '#141414', border: '1px solid #1e1e1e', color: '#e5e5e5' }}>
                <DialogHeader className="px-6 py-4" style={{ borderBottom: '1px solid #1e1e1e' }}>
                  <DialogTitle className="text-[15px] font-semibold" style={{ color: '#e5e5e5' }}>
                    {dialogTitle[activeTab]}
                  </DialogTitle>
                  <DialogDescription className="text-[12px] mt-1" style={{ color: '#666' }}>
                    {isApproved ? "Transaction details and proof of payment" : "Review the transaction details and proof of payment"}
                    {!isRejected && (
                      <>
                        <br />
                        <span style={{ color: '#555' }}>Receipt: </span>
                        <a href={`/reciept/${transaction.token}`} className="hover:underline" style={{ color: '#888' }}>
                          breezesnu.com/reciept/{transaction.token}
                        </a>
                      </>
                    )}
                  </DialogDescription>
                </DialogHeader>
                <div className="p-6">
                  <TransactionVerify
                    merchMap={merchMap}
                    eventMap={eventMap}
                    transaction={transaction}
                    showActions={showActions}
                    isRejected={isRejected}
                  />
                </div>
              </DialogContent>
            </Dialog>
          ))}
        </div>
      )}
    </div>
  );
}
