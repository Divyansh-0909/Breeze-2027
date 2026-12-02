"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ExternalLink,
  Mail,
  X,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import type { ReceiptEvidence } from "@/lib/payments/receipt";
import type { StatementEvidence } from "@/lib/payments/paytm-statement";
import type { Comparison } from "@/lib/payments/receipt-comparison";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";

export type CatalogEventItem = {
  created_at: Date;
  event_name: string;
  event_description: string;
  event_price: number;
  event_pair_price: number | null;
  event_org: string | null;
  event_venue: string | null;
  event_date: string | null;
};

export type CatalogMerchItem = {
  created_at: Date;
  product_name: string;
  product_price: number;
  product_description: string;
};

export type OrderDetailsRecord = {
  token: string;
  name: string;
  email: string;
  phone?: string | null;
  address?: string | null;
  student_details?: string | null;
  amount: string | number | bigint;
  proof?: string | null;
  paymentReference?: string | null;
  paymentStatus?: string | null;
  paymentReviewReason?: string | null;
  claimedBankReference?: string | null;
  bankReference?: string | null;
  approved?: boolean | null;
  rejected?: boolean;
  rejection_reason?: string | null;
  email_sent?: boolean;
  accommodation?: readonly string[] | null;
  accommodation_price?: string | number | bigint | null;
  cart?: unknown;
  paymentAccountId?: string | null;
  paymentAccount?: { label: string } | null;
  paymentEmails?: { kind: string; status: string; attempts: number }[];
  paymentAudits?: { action: string; createdAt: string | Date }[];
  jevLabels?: {
    label: string;
    confidence: number;
    model?: string | null;
    bankReference: string | null;
  }[];
};

type CartMap = Record<string, Record<string, number>>;

const primaryButtonClass =
  "admin-squircle-sm inline-flex items-center justify-center gap-1.5 bg-[#e5e5e5] px-3.5 py-1.5 text-[12px] font-medium text-[#0a0a0a] transition-colors hover:bg-[#d4d4d4] disabled:cursor-not-allowed disabled:opacity-40";
const secondaryButtonClass =
  "admin-squircle-sm inline-flex items-center justify-center gap-1.5 border border-[#262626] bg-[#1a1a1a] px-3 py-1.5 text-[12px] font-medium text-[#d4d4d4] transition-colors hover:border-[#333] hover:bg-[#222] disabled:cursor-not-allowed disabled:opacity-40";

export function orderStatusBadge(order: {
  rejected?: boolean;
  approved?: boolean | null;
  paymentStatus?: string | null;
}): {
  variant: NonNullable<BadgeProps["variant"]>;
  label: string;
} {
  if (order.rejected) return { variant: "destructive", label: "Rejected" };
  if (
    order.paymentStatus === "APPROVED_REVIEW_REQUIRED" ||
    order.paymentStatus === "NEEDS_REVIEW"
  ) {
    return { variant: "warning", label: "Needs review" };
  }
  if (order.approved || order.paymentStatus === "APPROVED") {
    return { variant: "success", label: "Approved" };
  }
  if (order.paymentStatus === "AWAITING_STATEMENT") {
    return { variant: "info", label: "Waiting for statement" };
  }
  const readable = (order.paymentStatus || "Awaiting verification")
    .replaceAll("_", " ")
    .toLowerCase();
  return {
    variant: "secondary",
    label: readable.charAt(0).toUpperCase() + readable.slice(1),
  };
}

type ReceiptCheckResult = {
  receipt: ReceiptEvidence | null;
  receiptIssue: string | null;
  expectedRecipientUpi: Comparison;
  referenceFound: boolean;
  more: boolean;
  candidates: {
    id: string; bankReference: string | null; date: string; amountPaise: string; direction: string;
    account: string; sameAccount: boolean; review: boolean;
    statementEvidence: StatementEvidence | null; fields: Record<string, Comparison>;
  }[];
};

function displayPaise(value: string) {
  const paise = BigInt(value);
  return "₹" + String(paise / BigInt(100)) + "." + String(paise % BigInt(100)).padStart(2, "0");
}

function ReceiptStatementCheck({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReceiptCheckResult | null>(null);
  const [error, setError] = useState("");

  async function check() {
    setBusy(true);
    setResult(null);
    setError("");
    try {
      const response = await fetch("/api/breeze-admin/payments/receipt-check", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The receipt check failed.");
      setResult(data);
    } catch (error) {
      setError(error instanceof Error ? error.message : "The receipt check failed.");
    } finally {
      setBusy(false);
    }
  }

  const receipt = result?.receipt;
  const readings = receipt ? [
    ["Payment app", receipt.app],
    ["Status on receipt", receipt.status],
    ["Date and time", [receipt.date, receipt.time].filter(Boolean).join(" · ")],
    ["Amount", receipt.amountPaise && displayPaise(receipt.amountPaise)],
    ["UPI reference", receipt.bankReference],
    ["Breeze order code", receipt.orderReference],
    ["Payer", receipt.payerName],
    ["Payer UPI ID", receipt.payerUpiId],
    ["Payer bank", [receipt.payerBank, receipt.payerAccountSuffix].filter(Boolean).join(" ")],
    ["Recipient", receipt.recipientName],
    ["Recipient UPI ID", receipt.recipientUpiId],
    ["App transaction ID", receipt.appTransactionId],
  ].filter(([, value]) => value) : [];

  return (
    <div className="space-y-2 text-xs text-[#bbb]">
      <button type="button" className={secondaryButtonClass} disabled={busy} onClick={check}>
        {busy ? "Checking receipt…" : "Check receipt against statement"}
      </button>
      <div aria-live="polite">
        {error && <p className="text-red-300">{error}</p>}
        {result && (
          <div className="space-y-3">
            {readings.length ? (
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded border border-[#262626] p-3">
                {readings.map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-[#888]">{label}</dt>
                    <dd className="break-words text-[#ddd]">{value}</dd>
                  </div>
                ))}
                {result.expectedRecipientUpi !== "Unavailable" && (
                  <div><dt className="text-[#888]">Recipient UPI on order</dt><dd>{result.expectedRecipientUpi}</dd></div>
                )}
              </dl>
            ) : <p>The receipt details could not be read clearly.</p>}
            {result.receiptIssue && <p className="text-amber-300">{result.receiptIssue}</p>}
            <p>{result.referenceFound ? "Verify these entries against the original receipt and statement." : "Check any suggested entries against the original statement before approving."}</p>
            {result.candidates.length ? (
              <ul className="divide-y divide-[#262626] rounded border border-[#262626]">
                {result.candidates.map(row => (
                  <li className="space-y-2 px-3 py-2" key={row.id}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>{row.date} {row.statementEvidence?.time}</span>
                      <span className="break-all font-mono">{row.bankReference || "Reference missing"}</span>
                      <span>{displayPaise(row.amountPaise)} · {row.direction === "CREDIT" ? "Credit" : "Debit"}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>{row.account}</span>
                      {row.statementEvidence && <span>Statement page {row.statementEvidence.page}</span>}
                      {!row.sameAccount ? <span className="text-amber-300">Different receiving account</span>
                        : row.review && <span className="text-amber-300">Review required</span>}
                    </div>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                      {Object.entries(row.fields).map(([name, value]) => (
                        <div key={name} className="flex flex-wrap gap-x-1">
                          <dt className="text-[#888]">{name}</dt>
                          <dd className={value === "Different" ? "text-amber-300" : undefined}>{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
            ) : <p>No candidate entries in reviewed statements.</p>}
            {result.more && <p>More entries are available in the original statements.</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function PaymentProofSection({
  proof,
  previewOnly,
}: {
  proof?: string | null;
  previewOnly: boolean;
}) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setImageUrl(null);
    setError("");
    if (!proof || previewOnly) {
      setLoading(false);
      return;
    }

    let alive = true;
    let objectUrl: string | undefined;
    setLoading(true);

    async function loadProof(path: string) {
      try {
        const supabase = createClient();
        const { data, error: downloadError } = await supabase.storage
          .from("transaction-proofs")
          .download(path);

        if (downloadError || !data) {
          throw new Error("Proof could not be loaded.");
        }
        if (alive) {
          objectUrl = URL.createObjectURL(data);
          setImageUrl(objectUrl);
        }
      } catch {
        if (alive) {
          setError(
            "Proof could not be loaded. Check the bank entry or ask the customer to resend it."
          );
        }
      } finally {
        if (alive) setLoading(false);
      }
    }

    void loadProof(proof);
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [proof, previewOnly]);

  return (
    <div
      className="admin-squircle-card space-y-2.5 border p-3 sm:p-4"
      style={{ background: "#0f0f0f", borderColor: "#222" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#666]">
          Payment proof
        </h3>
        {imageUrl && (
          <button
            type="button"
            onClick={() => window.open(imageUrl, "_blank", "noopener,noreferrer")}
            className={secondaryButtonClass + " px-2.5 py-1 text-[11px]"}
          >
            <ExternalLink className="h-3 w-3" />
            Open full size
          </button>
        )}
      </div>

      {previewOnly ? (
        <p className="text-[12px] text-[#666]">
          No payment proof preview uploaded in preview mode.
        </p>
      ) : !proof ? (
        <p className="text-[12px] text-[#666]">
          No payment proof uploaded yet. Check the order reference and bank statement.
        </p>
      ) : loading ? (
        <div
          className="admin-squircle-sm flex h-[180px] items-center justify-center border text-[12px] text-[#666]"
          style={{ background: "#0a0a0a", borderColor: "#1e1e1e" }}
        >
          Loading payment proof…
        </div>
      ) : error || !imageUrl ? (
        <div
          className="admin-squircle-sm flex min-h-[100px] items-center justify-center border px-4 py-3 text-center text-[12px] text-[#999]"
          style={{ background: "#0a0a0a", borderColor: "#1e1e1e" }}
        >
          {error || "Proof could not be loaded."}
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          onClick={() => window.open(imageUrl, "_blank", "noopener,noreferrer")}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              window.open(imageUrl, "_blank", "noopener,noreferrer");
            }
          }}
          className="admin-squircle-sm relative h-[240px] w-full cursor-pointer overflow-hidden border transition-colors hover:border-[#444]"
          style={{ background: "#0a0a0a", borderColor: "#262626" }}
          title="Click to open full size"
        >
          <Image
            src={imageUrl}
            alt="Payment proof"
            fill
            unoptimized
            className="object-contain p-2"
          />
        </div>
      )}
    </div>
  );
}

/** Shared slide-over details sheet used by both Payments Queue and Transactions rows. */
export function OrderDetailsSheet({
  order,
  onClose,
  previewOnly = false,
  busy = false,
  eventMap,
  merchMap,
  onRetryEmail,
  onApprove,
  onReject,
}: {
  order: OrderDetailsRecord | null;
  onClose: () => void;
  previewOnly?: boolean;
  busy?: boolean;
  eventMap?: Map<string, CatalogEventItem>;
  merchMap?: Map<string, CatalogMerchItem>;
  onRetryEmail?: (token: string, kind: string) => Promise<void> | void;
  onApprove?: (token: string) => Promise<void> | void;
  onReject?: (token: string, reason: string) => Promise<boolean | void> | void;
}) {
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [decisionBusy, setDecisionBusy] = useState<"" | "approve" | "reject">("");

  useEffect(() => {
    setRejectDialogOpen(false);
    setRejectionReason("");
    setDecisionBusy("");
  }, [order?.token]);

  const badge = order ? orderStatusBadge(order) : null;
  const cart = (order?.cart && typeof order.cart === "object"
    ? order.cart
    : {}) as CartMap;
  const cartEntries = Object.entries(cart);
  const accommodation = order?.accommodation ?? [];
  const hasCatalog = Boolean(eventMap || merchMap);
  const showItemsCard =
    Boolean(order) &&
    ((cartEntries.length > 0 && hasCatalog) || accommodation.length > 0);
  const canDecide =
    !previewOnly &&
    Boolean(order) &&
    ((Boolean(onApprove) && !order?.approved) ||
      (Boolean(onReject) && !order?.approved && !order?.rejected));

  async function handleApproveClick() {
    if (!order || !onApprove) return;
    setDecisionBusy("approve");
    try {
      await onApprove(order.token);
    } finally {
      setDecisionBusy("");
    }
  }

  async function handleRejectSubmit() {
    if (!order || !onReject || !rejectionReason.trim()) return;
    setDecisionBusy("reject");
    try {
      const result = await onReject(order.token, rejectionReason.trim());
      if (result !== false) {
        setRejectDialogOpen(false);
        setRejectionReason("");
      }
    } finally {
      setDecisionBusy("");
    }
  }

  return (
    <Sheet
      open={Boolean(order)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="admin-squircle-sheet-right flex w-full flex-col gap-0 border-l border-[#1e1e1e] bg-[#141414] p-0 text-[#e5e5e5] sm:max-w-[560px]"
      >
        {order && badge && (
          <>
            <SheetHeader
              className="px-3.5 py-3 pr-12 text-left sm:px-5 sm:py-4"
              style={{ borderBottom: "1px solid #1e1e1e" }}
            >
              <div className="flex flex-wrap items-center gap-2 pr-8">
                <SheetTitle
                  className="font-mono text-[15px]"
                  style={{ color: "#e5e5e5" }}
                >
                  {order.paymentReference || "Legacy order"}
                </SheetTitle>
                <Badge variant={badge.variant}>{badge.label}</Badge>
              </div>
              <SheetDescription style={{ color: "#666" }}>
                {order.name} · ₹{Number(order.amount).toLocaleString("en-IN")}
              </SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-3 overflow-y-auto overflow-x-hidden p-3 sm:space-y-4 sm:p-5">
              {/* Customer & payment summary */}
              <div
                className="admin-squircle-card space-y-2.5 border p-3 text-[12px] sm:p-4"
                style={{ background: "#0f0f0f", borderColor: "#222" }}
              >
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#666]">
                  Payment summary
                </h3>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] text-[#666]">Student name</p>
                    <p className="mt-0.5 font-medium text-[#e5e5e5]">
                      {order.name}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#666]">Student email</p>
                    <p className="mt-0.5 break-all text-[#ccc]">
                      {order.email}
                    </p>
                  </div>
                  {order.phone && (
                    <div>
                      <p className="text-[11px] text-[#666]">Phone</p>
                      <p className="mt-0.5 text-[#ccc]">{order.phone}</p>
                    </div>
                  )}
                  {order.address && (
                    <div>
                      <p className="text-[11px] text-[#666]">Roll number</p>
                      <p className="mt-0.5 text-[#ccc]">{order.address}</p>
                    </div>
                  )}
                  {order.student_details && (
                    <div className="sm:col-span-2">
                      <p className="text-[11px] text-[#666]">Student status</p>
                      <p className="mt-0.5 text-[#ccc]">
                        {order.student_details}
                      </p>
                    </div>
                  )}
                  <div>
                    <p className="text-[11px] text-[#666]">Paid to account</p>
                    <p className="mt-0.5 text-[#ccc]">
                      {order.paymentAccount?.label || "Legacy account"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#666]">Amount</p>
                    <p
                      className="mt-0.5 font-medium"
                      style={{
                        color: order.approved ? "#34d399" : "#e5e5e5",
                      }}
                    >
                      ₹{Number(order.amount).toLocaleString("en-IN")}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#666]">
                      UTR / Bank reference
                    </p>
                    <p className="mt-0.5 break-all font-mono text-[11px] text-[#ccc]">
                      {order.bankReference ||
                        order.claimedBankReference ||
                        "Not entered yet"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#666]">Order link ID</p>
                    <p className="mt-0.5 break-all font-mono text-[11px] text-[#777]">
                      {order.token}
                    </p>
                  </div>
                </div>
              </div>

              {/* Inline Payment Proof */}
              <PaymentProofSection proof={order.proof} previewOnly={previewOnly} />
              {!previewOnly && order.proof && order.paymentAccountId && !order.approved && !order.rejected && (
                <ReceiptStatementCheck key={order.proof} token={order.token} />
              )}

              {/* Order items & accommodation (shown when cart metadata is supplied) */}
              {showItemsCard && (
                <div
                  className="admin-squircle-card space-y-3 border p-3 text-[12px] sm:p-4"
                  style={{ background: "#0f0f0f", borderColor: "#222" }}
                >
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#666]">
                    Items &amp; accommodation
                  </h3>
                  {accommodation.length > 0 && (
                    <div
                      className="space-y-2 pb-3"
                      style={{ borderBottom: "1px solid #1a1a1a" }}
                    >
                      <p className="text-[11px] text-[#666]">Accommodation</p>
                      <div className="flex flex-wrap gap-1.5">
                        {accommodation.map((day, index) => (
                          <span
                            key={index}
                            className="rounded px-2 py-0.5 text-[11px]"
                            style={{
                              background: "#1a1a1a",
                              color: "#aaa",
                              border: "1px solid #262626",
                            }}
                          >
                            {day.slice(0, 3) + " " + day.slice(3)}
                          </span>
                        ))}
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#666]">Accommodation total</span>
                        <span className="font-medium text-emerald-400">
                          ₹{Number(order.accommodation_price || 0).toLocaleString("en-IN")}
                        </span>
                      </div>
                    </div>
                  )}

                  {cartEntries.map(([itemId, sizes]) => {
                    const event = eventMap?.get(itemId);
                    const merch = merchMap?.get(itemId);
                    if (!event && !merch) return null;
                    return (
                      <div
                        key={itemId}
                        className="space-y-2 pb-3 last:border-b-0 last:pb-0"
                        style={{ borderBottom: "1px solid #1a1a1a" }}
                      >
                        {event && (
                          <>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[13px] font-medium text-[#e5e5e5]">
                                {event.event_name}
                              </span>
                              {event.event_org && (
                                <span className="text-[11px] text-[#666]">
                                  {event.event_org}
                                </span>
                              )}
                            </div>
                            <div className="space-y-1">
                              {Object.entries(sizes).map(([ticketType, quantity]) => {
                                const isPair = ticketType === "PAIR";
                                const unitPrice = isPair
                                  ? event.event_pair_price || event.event_price
                                  : event.event_price;
                                return (
                                  <div
                                    key={ticketType}
                                    className="admin-squircle-xs flex items-center justify-between px-2.5 py-1.5"
                                    style={{ background: "#141414" }}
                                  >
                                    <span className="text-[#888]">
                                      {isPair ? "Pair" : "Single"}
                                    </span>
                                    <span className="text-[#aaa]">×{quantity}</span>
                                    <span className="font-medium text-emerald-400">
                                      ₹{(unitPrice * quantity).toLocaleString("en-IN")}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </>
                        )}
                        {merch && (
                          <>
                            <span className="block text-[13px] font-medium text-[#e5e5e5]">
                              {merch.product_name}
                            </span>
                            <div className="space-y-1">
                              {Object.entries(sizes).map(([size, quantity]) => (
                                <div
                                  key={size}
                                  className="admin-squircle-xs flex items-center justify-between px-2.5 py-1.5"
                                  style={{ background: "#141414" }}
                                >
                                  <span className="text-[#888]">Size {size}</span>
                                  <span className="text-[#aaa]">×{quantity}</span>
                                  <span className="font-medium text-emerald-400">
                                    ₹{(merch.product_price * quantity).toLocaleString("en-IN")}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Rejection reason / Review reason / Automated hints */}
              {(order.paymentReviewReason ||
                (order.rejected && order.rejection_reason) ||
                (order.jevLabels && order.jevLabels.length > 0)) && (
                <div
                  className="admin-squircle-card space-y-2 border p-3 sm:p-4"
                  style={{ background: "#0f0f0f", borderColor: "#222" }}
                >
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#666]">
                    Review notes
                  </h3>
                  {order.rejected && order.rejection_reason && (
                    <Alert variant="destructive">
                      <AlertCircle />
                      <AlertTitle>Rejection reason</AlertTitle>
                      <AlertDescription>{order.rejection_reason}</AlertDescription>
                      {order.email_sent && (
                        <AlertAction>
                          <span
                            className="flex items-center gap-1 rounded px-2 py-0.5 text-[10px]"
                            style={{
                              background: "rgba(52,211,153,0.1)",
                              color: "#34d399",
                            }}
                          >
                            <Mail size={10} /> Sent
                          </span>
                        </AlertAction>
                      )}
                    </Alert>
                  )}
                  {order.paymentReviewReason && (
                    <Alert variant="warning">
                      <AlertTriangle />
                      <AlertTitle>Needs manual check</AlertTitle>
                      <AlertDescription>{order.paymentReviewReason}</AlertDescription>
                    </Alert>
                  )}
                  {order.jevLabels?.map((jev, index) => (
                    <div
                      key={index}
                      className="admin-squircle-sm flex flex-wrap items-center justify-between gap-2 border border-sky-500/20 bg-sky-500/5 px-3 py-2 text-[12px]"
                      title="Advisory review note only. Payments always require exact verification."
                    >
                      <div className="flex items-center gap-2 text-sky-200">
                        <Badge variant="info">Review note</Badge>
                        <span className="font-semibold">{jev.label}</span>
                        <span className="text-sky-300/80">
                          ({(jev.confidence * 100).toFixed(0)}%)
                        </span>
                      </div>
                      {jev.bankReference && (
                        <span className="font-mono text-[11px] text-sky-300">
                          {jev.bankReference}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Email delivery */}
              {order.paymentEmails !== undefined && (
                <div
                  className="admin-squircle-card space-y-2.5 border p-3 sm:p-4"
                  style={{ background: "#0f0f0f", borderColor: "#222" }}
                >
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#666]">
                    Email notifications
                  </h3>
                  {order.paymentEmails.length === 0 ? (
                    <p className="text-[12px] text-[#666]">
                      No confirmation or update emails sent yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {order.paymentEmails.map((email) => (
                        <div
                          key={email.kind}
                          className="admin-squircle-sm flex flex-wrap items-center justify-between gap-2 border border-[#1e1e1e] bg-[#141414] px-3 py-2 text-[12px]"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-[#e5e5e5]">
                              {email.kind}
                            </span>
                            <Badge
                              variant={
                                email.status === "FAILED"
                                  ? "destructive"
                                  : email.status === "SENT"
                                    ? "success"
                                    : "warning"
                              }
                            >
                              {email.status}
                            </Badge>
                            <span className="text-[11px] text-[#666]">
                              ({email.attempts} tr
                              {email.attempts === 1 ? "y" : "ies"})
                            </span>
                          </div>
                          {email.status === "FAILED" &&
                            onRetryEmail &&
                            !previewOnly && (
                              <button
                                type="button"
                                className={secondaryButtonClass}
                                disabled={busy || Boolean(decisionBusy)}
                                onClick={() =>
                                  void onRetryEmail(order.token, email.kind)
                                }
                              >
                                Resend email
                              </button>
                            )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Activity log */}
              {order.paymentAudits !== undefined && (
                <div
                  className="admin-squircle-card space-y-2.5 border p-3 sm:p-4"
                  style={{ background: "#0f0f0f", borderColor: "#222" }}
                >
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#666]">
                    Activity log
                  </h3>
                  {order.paymentAudits.length === 0 ? (
                    <p className="text-[12px] text-[#666]">
                      No activity logged yet.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-[12px]">
                      {order.paymentAudits.map((audit, index) => (
                        <li
                          key={index}
                          className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1a1a1a] pb-1.5 last:border-b-0 last:pb-0"
                        >
                          <span className="font-mono text-[11px] text-[#ccc]">
                            {audit.action}
                          </span>
                          <span className="text-[11px] text-[#666]">
                            {new Date(audit.createdAt).toLocaleString("en-IN")}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <SheetFooter
              className="flex-row flex-wrap items-center justify-between gap-2 px-3.5 py-3 sm:px-5 sm:py-3.5"
              style={{
                background: "rgba(15, 15, 15, 0.7)",
                borderTop: "1px solid #1e1e1e",
              }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  className={secondaryButtonClass}
                  title="Open the payment & QR status page the student sees"
                  href={
                    previewOnly
                      ? "/payments/preview"
                      : `/checkout?token=${order.token}`
                  }
                >
                  Student payment page
                </Link>
                {order.approved && !previewOnly && (
                  <Link
                    className={canDecide ? secondaryButtonClass : primaryButtonClass}
                    href={`/reciept/${order.token}`}
                  >
                    View receipt
                  </Link>
                )}
              </div>

              {canDecide && (
                <div className="flex flex-wrap items-center gap-2">
                  {onApprove && !order.approved && (
                    <button
                      type="button"
                      disabled={busy || Boolean(decisionBusy)}
                      onClick={() => void handleApproveClick()}
                      className="admin-squircle-sm inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                      style={{
                        background: "rgba(52,211,153,0.12)",
                        color: "#34d399",
                        border: "1px solid rgba(52,211,153,0.28)",
                      }}
                    >
                      <Check size={14} />
                      {decisionBusy === "approve"
                        ? "Processing…"
                        : order.rejected
                          ? "Approve Now"
                          : "Accept"}
                    </button>
                  )}

                  {onReject && !order.approved && !order.rejected && (
                    <button
                      type="button"
                      disabled={busy || Boolean(decisionBusy)}
                      onClick={() => setRejectDialogOpen(true)}
                      className="admin-squircle-sm inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                      style={{
                        background: "rgba(248,113,113,0.12)",
                        color: "#f87171",
                        border: "1px solid rgba(248,113,113,0.28)",
                      }}
                    >
                      <X size={14} />
                      Reject
                    </button>
                  )}
                </div>
              )}
            </SheetFooter>

            <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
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
                  <DialogTitle
                    className="text-[15px] font-semibold"
                    style={{ color: "#e5e5e5" }}
                  >
                    Reject Transaction
                  </DialogTitle>
                  <DialogDescription
                    className="mt-1 text-[12px]"
                    style={{ color: "#666" }}
                  >
                    Provide a reason for rejection. The customer will be notified
                    via email.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 p-3.5 sm:p-5">
                  <div className="space-y-1.5">
                    <Label
                      className="text-[12px] font-medium"
                      style={{ color: "#888" }}
                      htmlFor="sheet-rejection-reason"
                    >
                      Reason <span style={{ color: "#f87171" }}>*</span>
                    </Label>
                    <Textarea
                      id="sheet-rejection-reason"
                      placeholder="e.g., Payment proof is unclear, incorrect amount..."
                      value={rejectionReason}
                      onChange={(event) => setRejectionReason(event.target.value)}
                      className="admin-squircle-sm min-h-[80px] resize-none text-[13px]"
                      style={{
                        background: "#0a0a0a",
                        border: "1px solid #262626",
                        color: "#e5e5e5",
                      }}
                    />
                  </div>
                  <Alert variant="warning">
                    <Mail />
                    <AlertTitle>Customer notification</AlertTitle>
                    <AlertDescription>
                      The customer will receive an email with your rejection reason
                      and instructions to contact support.
                    </AlertDescription>
                  </Alert>
                </div>
                <DialogFooter
                  className="gap-2 px-5 py-3"
                  style={{ borderTop: "1px solid #1e1e1e" }}
                >
                  <DialogClose asChild>
                    <Button
                      disabled={decisionBusy === "reject"}
                      className="admin-squircle-sm h-8 cursor-pointer text-[13px] font-medium"
                      style={{
                        background: "transparent",
                        border: "1px solid #262626",
                        color: "#888",
                      }}
                    >
                      Cancel
                    </Button>
                  </DialogClose>
                  <Button
                    onClick={() => void handleRejectSubmit()}
                    disabled={decisionBusy === "reject" || !rejectionReason.trim()}
                    className="admin-squircle-sm h-8 cursor-pointer text-[13px] font-medium"
                    style={{
                      background: "rgba(239,68,68,0.9)",
                      color: "#fff",
                      opacity:
                        decisionBusy === "reject" || !rejectionReason.trim()
                          ? 0.5
                          : 1,
                    }}
                  >
                    {decisionBusy === "reject"
                      ? "Rejecting…"
                      : "Confirm Rejection"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
