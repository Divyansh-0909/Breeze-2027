"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from "lucide-react";
import type { ColumnMap } from "@/lib/payments/statements";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Account = {
  id: string;
  label: string;
  bankName: string;
  accountLast4: string;
  upiId: string;
  payeeName: string;
  active: boolean;
  noteMatchingVerified: boolean;
  _count?: { transactions: number };
};
type Order = {
  token: string;
  name: string;
  email: string;
  amount: string;
  paymentReference: string;
  paymentStatus: string;
  paymentReviewReason?: string;
  claimedBankReference?: string;
  bankReference?: string;
  approved: boolean;
  rejected: boolean;
  paymentAccount?: { label: string };
  paymentEmails: { kind: string; status: string; attempts: number }[];
  paymentAudits: { action: string; createdAt: string }[];
  jevLabels?: {
    label: string;
    confidence: number;
    model?: string | null;
    bankReference: string | null;
  }[];
};
type Draft = {
  statementId: string;
  accountId: string;
  reviewed: boolean;
  headers: string[];
  rows: string[][];
  rowCount: number;
  warnings: string[];
  sourceText: string;
  columns: ColumnMap;
  format: string;
};
type Preview = {
  normalized: {
    sourceRow: number;
    bookedAt: string;
    amountPaise: string;
    direction: string;
    bankReference: string;
    orderReferences: string[];
  }[];
  offset: number;
  transactionCount: number;
  errors: { row: number; message: string }[];
  errorCount: number;
  ignored: number;
};
type NoticeState = {
  variant: "success" | "info" | "warning";
  title: string;
  message: string;
};

const emptyColumns: ColumnMap = {
  date: -1,
  description: -1,
  credit: -1,
  debit: -1,
  amount: -1,
  direction: -1,
  reference: -1,
};
const canonicalColumns: ColumnMap = {
  date: 0,
  description: 1,
  credit: 2,
  debit: 3,
  reference: 4,
  amount: -1,
  direction: -1,
};

const fieldClass =
  "w-full rounded-md border border-[#262626] bg-[#0a0a0a] px-3 py-2 text-[13px] text-[#e5e5e5] placeholder:text-[#555] focus:border-[#444] focus:outline-none";
const primaryButtonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-md bg-[#e5e5e5] px-3.5 py-2 text-[13px] font-medium text-[#0a0a0a] transition-colors hover:bg-[#d4d4d4] disabled:cursor-not-allowed disabled:opacity-40";
const secondaryButtonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-[#262626] bg-[#1a1a1a] px-3 py-2 text-[13px] font-medium text-[#d4d4d4] transition-colors hover:border-[#333] hover:bg-[#222] disabled:cursor-not-allowed disabled:opacity-40";
const sectionClass =
  "min-w-0 rounded-xl border border-[#1e1e1e] bg-[#141414] p-5 sm:p-6";

const sampleAccount: Account = {
  id: "preview-account",
  label: "Sample receiving account",
  bankName: "Example Bank",
  accountLast4: "0000",
  upiId: "demo@invalid",
  payeeName: "Sample recipient",
  active: true,
  noteMatchingVerified: false,
  _count: { transactions: 1 },
};
const sampleOrder: Order = {
  token: "preview",
  name: "Example student",
  email: "student@example.invalid",
  amount: "800",
  paymentReference: "BZ27ABCDEFGHJK",
  paymentStatus: "AWAITING_STATEMENT",
  approved: false,
  rejected: false,
  paymentAccount: { label: sampleAccount.label },
  paymentEmails: [],
  paymentAudits: [],
};

function statusBadge(order: Order) {
  if (order.rejected) {
    return "border-red-500/25 bg-red-500/10 text-red-400";
  }
  if (order.paymentStatus === "APPROVED_REVIEW_REQUIRED" || order.paymentStatus === "NEEDS_REVIEW") {
    return "border-amber-500/25 bg-amber-500/10 text-amber-300";
  }
  if (order.approved || order.paymentStatus === "APPROVED") {
    return "border-emerald-500/25 bg-emerald-500/10 text-emerald-400";
  }
  if (order.paymentStatus === "AWAITING_STATEMENT") {
    return "border-sky-500/25 bg-sky-500/10 text-sky-300";
  }
  return "border-[#2a2a2a] bg-[#1a1a1a] text-[#888]";
}

export default function PaymentsDashboard({
  previewOnly = false,
}: {
  previewOnly?: boolean;
}) {
  const [ready, setReady] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>(
    previewOnly ? [sampleAccount] : []
  );
  const [orders, setOrders] = useState<Order[]>(
    previewOnly ? [sampleOrder] : []
  );
  const [statements, setStatements] = useState<
    {
      id: string;
      filename: string;
      reviewed: boolean;
      account: { label: string };
    }[]
  >([]);
  const [accountId, setAccountId] = useState(
    previewOnly ? sampleAccount.id : ""
  );
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [columns, setColumns] = useState<ColumnMap>(emptyColumns);
  const [dateOrder, setDateOrder] = useState<"DMY" | "MDY">("DMY");
  const [correctedCsv, setCorrectedCsv] = useState("");
  const [normalized, setNormalized] = useState<Preview | null>(null);
  const [accountConfirmed, setAccountConfirmed] = useState(false);
  const [extractionConfirmed, setExtractionConfirmed] = useState(false);
  const [jevConfigured, setJevConfigured] = useState(false);
  const [jevModel, setJevModel] = useState<string | null>(null);
  const [jevNotice, setJevNotice] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [verifyNotesTarget, setVerifyNotesTarget] = useState<Account | null>(
    null
  );

  const request = useCallback(async (url: string, options?: RequestInit) => {
    const response = await fetch(url, options);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "The request failed.");
    return data;
  }, []);

  const reload = useCallback(async () => {
    if (previewOnly) return;
    const [accountData, paymentData] = await Promise.all([
      request("/api/breeze-admin/payments/accounts"),
      request("/api/breeze-admin/payments"),
    ]);
    const loadedAccounts = accountData.accounts as Account[];
    setAccounts(loadedAccounts);
    setOrders(paymentData.orders);
    setStatements(paymentData.statements);
    setJevConfigured(paymentData.jevConfigured);
    setJevModel(paymentData.jevModel ?? null);
    setAccountId((current) => {
      if (current && loadedAccounts.some((a) => a.id === current)) return current;
      return loadedAccounts.find((a) => a.active)?.id || "";
    });
  }, [previewOnly, request]);

  useEffect(() => {
    setReady(true);
    void reload().catch((err) => setError(err.message));
  }, [reload]);

  const post = (url: string, body: unknown, method = "POST") =>
    request(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  async function addAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy("account");
    setError("");
    try {
      const values = Object.fromEntries(new FormData(form).entries());
      if (previewOnly) {
        setAccounts((existing) => [
          ...existing,
          {
            ...values,
            id: `preview-${Date.now()}`,
            active: false,
            noteMatchingVerified: false,
          } as unknown as Account,
        ]);
      } else {
        await post("/api/breeze-admin/payments/accounts", values);
        await reload();
      }
      form.reset();
      setNotice({
        variant: "success",
        title: previewOnly ? "Preview account added" : "Account saved",
        message: previewOnly
          ? "Preview account added locally."
          : "Account saved. Activate it when ready to receive new orders.",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save account.");
    } finally {
      setBusy("");
    }
  }

  async function accountAction(account: Account, action: string) {
    setBusy("account");
    setError("");
    try {
      if (previewOnly) {
        setAccounts((items) =>
          items.map((item) => ({
            ...item,
            active:
              action === "activate"
                ? item.id === account.id
                : action === "deactivate" && item.id === account.id
                  ? false
                  : item.active,
            noteMatchingVerified:
              item.id === account.id &&
              ["verifyNotes", "disableNotes"].includes(action)
                ? action === "verifyNotes"
                : item.noteMatchingVerified,
          }))
        );
      } else {
        await post(
          "/api/breeze-admin/payments/accounts",
          { id: account.id, action, confirmed: action === "verifyNotes" },
          "PATCH"
        );
        await reload();
      }
      setNotice({
        variant: "success",
        title: "Account updated",
        message:
          "Account updated. Existing orders keep their original receiving account.",
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update account."
      );
    } finally {
      setBusy("");
    }
  }

  function sampleStatement() {
    const sample: Draft = {
      statementId: "preview-statement",
      accountId: sampleAccount.id,
      reviewed: false,
      headers: ["Date", "Description", "Credit", "Debit", "Bank Reference"],
      rows: [
        [
          "07/10/2026",
          "UPI BREEZE BZ27ABCDEFGHJK",
          "800.00",
          "",
          "627912345678",
        ],
      ],
      rowCount: 1,
      warnings: ["Fictional statement for preview only."],
      sourceText: "Example statement",
      columns: canonicalColumns,
      format: "CSV",
    };
    setDraft(sample);
    setColumns(sample.columns);
    setNormalized(null);
    setAccountConfirmed(false);
    setExtractionConfirmed(false);
  }

  async function uploadStatement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("extract");
    setError("");
    setNormalized(null);
    setDraft(null);
    setAccountConfirmed(false);
    setExtractionConfirmed(false);
    setCorrectedCsv("");
    try {
      const form = new FormData(event.currentTarget);
      form.set("accountId", accountId);
      const data = await request("/api/breeze-admin/payments/statements", {
        method: "POST",
        body: form,
      });
      setDraft(data);
      setColumns(data.columns);
      setNotice(
        data.reviewed
          ? {
              variant: "info",
              title: "Statement already imported",
              message:
                "This file has already been imported. You can run matching again without creating duplicate credits.",
            }
          : {
              variant: "info",
              title: "Statement extracted",
              message:
                "Statement extracted. Map columns and preview before importing.",
            }
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Statement upload failed."
      );
    } finally {
      setBusy("");
    }
  }

  async function previewStatement(useCanonical = false, offset = 0) {
    if (!draft) return;
    setBusy("preview");
    setError("");
    setExtractionConfirmed(false);
    try {
      if (previewOnly) {
        setNormalized({
          normalized: [
            {
              sourceRow: 2,
              bookedAt: "2026-10-07T00:00:00.000Z",
              amountPaise: "80000",
              direction: "CREDIT",
              bankReference: "627912345678",
              orderReferences: ["BZ27ABCDEFGHJK"],
            },
          ],
          offset: 0,
          transactionCount: 1,
          errors: [],
          errorCount: 0,
          ignored: 0,
        });
        return;
      }
      const mapping = useCanonical ? canonicalColumns : columns;
      const data = await post("/api/breeze-admin/payments/statements", {
        action: "preview",
        statementId: draft.statementId,
        columns: mapping,
        dateOrder,
        correctedCsv: correctedCsv || undefined,
        offset,
      });
      setColumns(mapping);
      setDraft((current) =>
        current ? { ...current, headers: data.headers } : current
      );
      setNormalized(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Statement preview failed."
      );
    } finally {
      setBusy("");
    }
  }

  async function runMatching(id: string) {
    if (previewOnly) {
      setNotice({
        variant: "info",
        title: "Preview matching complete",
        message:
          "Preview only: an exact reference + ₹800 incoming credit would be eligible after account note testing. No real order was approved.",
      });
      return;
    }
    let afterToken: string | undefined,
      approved = 0,
      review = 0,
      waiting = 0,
      jevNote = "";
    do {
      const result = await post("/api/breeze-admin/payments", {
        action: "reconcile",
        accountId: id,
        afterToken,
      });
      approved += result.approved;
      review += result.review;
      waiting += result.waiting;
      setNotice({
        variant: "info",
        title: "Matching in progress",
        message: `Matching: ${approved} approved, ${review} need review, ${waiting} waiting for a statement.`,
      });
      afterToken = result.hasMore ? result.nextCursor : undefined;
      if (result.jev) {
        jevNote = result.jev.error
          ? ` ${activeAssistant} labelling paused: ${result.jev.error}`
          : result.jev.labelled
            ? ` ${activeAssistant} labelled ${result.jev.labelled} review entr${result.jev.labelled === 1 ? "y" : "ies"}.`
            : "";
      }
    } while (afterToken);
    const email = await post("/api/breeze-admin/payments", {
      action: "emails",
    });
    setNotice({
      variant: approved > 0 ? "success" : "info",
      title: "Matching complete",
      message: `${approved} approved, ${review} need review, ${waiting} waiting. ${email.configured ? `${email.sent} confirmation email(s) sent; remaining emails stay queued.` : "Email is not configured; confirmations are queued."}${jevNote}`,
    });
    await reload();
  }

  async function importStatement() {
    if (!draft) return;
    setBusy("import");
    setError("");
    try {
      if (previewOnly) {
        setDraft((current) =>
          current ? { ...current, reviewed: true } : current
        );
        await runMatching(draft.accountId);
        return;
      }
      const result = await post("/api/breeze-admin/payments/statements", {
        action: "commit",
        statementId: draft.statementId,
        columns,
        dateOrder,
        correctedCsv: correctedCsv || undefined,
        accountConfirmed,
        extractionConfirmed,
      });
      setDraft((current) =>
        current ? { ...current, reviewed: true } : current
      );
      setNotice({
        variant: result.conflicts > 0 ? "warning" : "success",
        title: "Statement imported",
        message: `${result.imported} entries imported; ${result.duplicates} duplicates skipped; ${result.conflicts} conflicts held for review.`,
      });
      await runMatching(result.accountId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Statement import failed."
      );
    } finally {
      setBusy("");
    }
  }

  async function runAction(action: () => Promise<void>) {
    setBusy("action");
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The action failed.");
    } finally {
      setBusy("");
    }
  }

  const activeAssistant = jevModel?.startsWith("cloudflare:") ? "Clef" : "Jev";
  const selected = accounts.find(
    (account) => account.id === (draft?.accountId || accountId)
  );
  const activeAccount = accounts.find((account) => account.active);
  const awaitingCount = orders.filter(
    (order) => !order.approved && !order.rejected
  ).length;
  const reviewCount = orders.filter((order) =>
    order.paymentStatus.includes("REVIEW")
  ).length;
  const approvedCount = orders.filter((order) => order.approved).length;
  const visibleOrders = orders.filter(
    (order) =>
      filter === "ALL" ||
      (filter === "REVIEW"
        ? order.paymentStatus.includes("REVIEW")
        : filter === "APPROVED"
          ? order.approved
          : !order.approved && !order.rejected)
  );

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-6 text-[#e5e5e5] sm:px-8">
      <fieldset disabled={!ready} className="min-w-0 space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#666]">
              Breeze 2027 · Payments
            </p>
            <h1 className="mt-1 text-[18px] font-semibold tracking-[-0.02em] text-[#e5e5e5]">
              Bank statement matching
            </h1>
            <p className="mt-0.5 text-[13px] text-[#666]">
              Manage receiving accounts, import bank statements, and verify exact payment matches.
            </p>
          </div>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={Boolean(busy)}
            onClick={() => void runAction(reload)}
          >
            Refresh
          </button>
        </div>

        {/* Stats strip */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border border-[#1e1e1e] bg-[#141414] px-4 py-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#555]">
              Active Account
            </p>
            <p
              className="mt-0.5 text-[14px] font-semibold"
              style={{ color: activeAccount ? "#34d399" : "#fbbf24" }}
            >
              {activeAccount ? activeAccount.label : "None active"}
            </p>
          </div>
          <div className="hidden h-8 w-px bg-[#1e1e1e] sm:block" />
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#555]">
              Pending
            </p>
            <p className="text-[20px] font-semibold text-[#fbbf24]">
              {awaitingCount}
            </p>
          </div>
          <div className="hidden h-8 w-px bg-[#1e1e1e] sm:block" />
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#555]">
              Needs Review
            </p>
            <p className="text-[20px] font-semibold text-[#f87171]">
              {reviewCount}
            </p>
          </div>
          <div className="hidden h-8 w-px bg-[#1e1e1e] sm:block" />
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#555]">
              Approved
            </p>
            <p className="text-[20px] font-semibold text-[#34d399]">
              {approvedCount}
            </p>
          </div>
        </div>

        {/* Preview banner */}
        {previewOnly && (
          <Alert variant="warning">
            <AlertTriangle />
            <AlertTitle>Preview mode</AlertTitle>
            <AlertDescription>
              Fictional records only — no database writes and no real payment approvals.
            </AlertDescription>
            <AlertAction>
              <Link
                href="/payments/preview"
                className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[12px] font-medium text-amber-200 transition-colors hover:bg-amber-500/20"
              >
                Customer preview
              </Link>
            </AlertAction>
          </Alert>
        )}

        {/* Sticky status & error alerts */}
        {(error || notice) && (
          <div className="sticky top-3 z-30 space-y-2">
            {error && (
              <Alert variant="destructive" className="shadow-xl">
                <AlertCircle />
                <AlertTitle>Action failed</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
                <AlertAction>
                  <button
                    type="button"
                    aria-label="Dismiss error"
                    onClick={() => setError("")}
                    className="rounded p-1 text-red-300/80 transition-colors hover:bg-red-500/15 hover:text-red-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </AlertAction>
              </Alert>
            )}
            {notice && (
              <Alert variant={notice.variant} className="shadow-xl">
                {notice.variant === "success" ? (
                  <CheckCircle2 />
                ) : notice.variant === "warning" ? (
                  <AlertTriangle />
                ) : (
                  <Info />
                )}
                <AlertTitle>{notice.title}</AlertTitle>
                <AlertDescription>{notice.message}</AlertDescription>
                <AlertAction>
                  <button
                    type="button"
                    aria-label="Dismiss update"
                    onClick={() => setNotice(null)}
                    className="rounded p-1 opacity-75 transition-colors hover:bg-white/10 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </AlertAction>
              </Alert>
            )}
          </div>
        )}

        {/* Receiving accounts */}
        <section className={sectionClass}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-[#e5e5e5]">
                Receiving accounts
              </h2>
              <p className="mt-1 text-[13px] text-[#666]">
                Account details stay fixed once created. Activating an account only affects new checkouts.
              </p>
            </div>
            <span className="rounded-full border border-[#262626] bg-[#1a1a1a] px-2.5 py-0.5 text-[11px] font-medium text-[#888]">
              {accounts.length} account{accounts.length === 1 ? "" : "s"}
            </span>
          </div>

          <div className="mt-5 grid gap-4 xl:grid-cols-2">
            {accounts.map((account) => (
              <div
                key={account.id}
                className="rounded-lg border p-4 transition-colors"
                style={{
                  background: "#0f0f0f",
                  borderColor: account.active
                    ? "rgba(52,211,153,0.35)"
                    : "#222",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <strong className="truncate text-[14px] text-[#e5e5e5]">
                      {account.label}
                    </strong>
                    {typeof account._count?.transactions === "number" && (
                      <span className="rounded-full border border-[#262626] bg-[#161616] px-2 py-0.5 text-[11px] text-[#888]">
                        {account._count.transactions} order
                        {account._count.transactions === 1 ? "" : "s"}
                      </span>
                    )}
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                      account.active
                        ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                        : "border-[#262626] bg-[#161616] text-[#666]"
                    }`}
                  >
                    {account.active ? "Active for new orders" : "Inactive"}
                  </span>
                </div>

                <p className="mt-2.5 text-[13px] text-[#ccc]">
                  {account.bankName} · ending {account.accountLast4}
                </p>
                <p className="mt-1 break-all font-mono text-[12px] text-[#888]">
                  {account.payeeName} · {account.upiId}
                </p>

                <div className="mt-3">
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                      account.noteMatchingVerified
                        ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                        : "border-amber-500/25 bg-amber-500/10 text-amber-300"
                    }`}
                  >
                    {account.noteMatchingVerified
                      ? "Order-note matching verified"
                      : "Order notes need a real payment test"}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={primaryButtonClass}
                    disabled={Boolean(busy)}
                    onClick={() =>
                      void accountAction(
                        account,
                        account.active ? "deactivate" : "activate"
                      )
                    }
                  >
                    {account.active ? "Pause new payments" : "Use for new orders"}
                  </button>
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    disabled={Boolean(busy)}
                    onClick={() => {
                      if (account.noteMatchingVerified) {
                        void accountAction(account, "disableNotes");
                      } else {
                        setVerifyNotesTarget(account);
                      }
                    }}
                  >
                    {account.noteMatchingVerified
                      ? "Disable note matching"
                      : "Confirm note test"}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <details className="mt-5 rounded-lg border border-[#1e1e1e] bg-[#0f0f0f] px-4 py-3">
            <summary className="cursor-pointer text-[13px] font-medium text-[#e5e5e5]">
              Add receiving account
            </summary>
            <form
              className="mt-4 grid gap-4 sm:grid-cols-2"
              onSubmit={addAccount}
            >
              {[
                ["label", "Account label", "Festival collection A"],
                ["bankName", "Bank name", "Receiving bank"],
                ["accountLast4", "Last four account digits", "1234"],
                ["upiId", "Receiving UPI ID", "recipient@bank"],
                ["payeeName", "Recipient name shown in UPI", "Account holder name"],
              ].map(([name, label, placeholder]) => (
                <label key={name} className="space-y-1.5 text-[12px] text-[#aaa]">
                  <span className="block">{label}</span>
                  <input
                    className={fieldClass}
                    name={name}
                    placeholder={placeholder}
                    required
                    maxLength={name === "accountLast4" ? 4 : 150}
                    pattern={name === "accountLast4" ? "[0-9]{4}" : undefined}
                  />
                </label>
              ))}
              <div className="flex items-end">
                <button
                  type="submit"
                  className={primaryButtonClass}
                  disabled={Boolean(busy)}
                >
                  Save account
                </button>
              </div>
            </form>
          </details>
        </section>

        {/* Import statement */}
        <section className={sectionClass}>
          <h2 className="text-[15px] font-semibold text-[#e5e5e5]">
            Import statement
          </h2>
          <p className="mt-1 text-[13px] text-[#666]">
            PDF or CSV · up to 10 MB (up to 100 text pages or 10 scanned OCR pages). Keep the bank export open while verifying extraction.
          </p>

          <form
            onSubmit={uploadStatement}
            className="mt-5 flex flex-col gap-4 lg:flex-row lg:items-end"
          >
            <label className="flex-1 space-y-1.5 text-[12px] text-[#aaa]">
              <span className="block">Receiving account</span>
              <select
                className={fieldClass}
                value={accountId}
                onChange={(event) => {
                  setAccountId(event.target.value);
                  setDraft(null);
                  setNormalized(null);
                }}
                required
              >
                <option value="">Choose account</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.label} · {account.bankName} · {account.accountLast4}
                    {account.active ? " (Active)" : ""}
                  </option>
                ))}
              </select>
            </label>

            {!previewOnly && (
              <label className="flex-1 space-y-1.5 text-[12px] text-[#aaa]">
                <span className="block">Bank export</span>
                <input
                  type="file"
                  name="file"
                  accept=".csv,.pdf,text/csv,application/pdf"
                  required
                  className="block w-full rounded-md border border-[#262626] bg-[#0a0a0a] px-3 py-1.5 text-[13px] text-[#aaa] file:mr-3 file:rounded file:border-0 file:bg-[#1e1e1e] file:px-2.5 file:py-1 file:text-[12px] file:font-medium file:text-[#e5e5e5]"
                />
              </label>
            )}

            {previewOnly ? (
              <button
                type="button"
                className={primaryButtonClass}
                onClick={sampleStatement}
              >
                Load sample statement
              </button>
            ) : (
              <button
                type="submit"
                className={primaryButtonClass}
                disabled={Boolean(busy) || !accountId}
              >
                {busy === "extract"
                  ? "Extracting statement…"
                  : "Extract and preview"}
              </button>
            )}
          </form>

          {draft && (
            <div className="mt-6 space-y-5 border-t border-[#1e1e1e] pt-5">
              <Alert variant="warning">
                <AlertTriangle />
                <AlertTitle>
                  Verify account: {selected?.label} · {selected?.bankName} ·{" "}
                  {selected?.accountLast4}
                </AlertTitle>
                <AlertDescription>
                  {draft.warnings.length > 0 ? (
                    draft.warnings.map((warning) => (
                      <p key={warning}>{warning}</p>
                    ))
                  ) : (
                    <p>Check extracted columns and values against your original statement.</p>
                  )}
                </AlertDescription>
              </Alert>

              {draft.headers.length > 0 && (
                <>
                  <p className="text-[13px] text-[#888]">
                    {draft.rowCount} extracted row{draft.rowCount === 1 ? "" : "s"}. Map columns below; no orders are approved during preview.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {(Object.keys(columns) as (keyof ColumnMap)[]).map(
                      (key) => (
                        <label
                          className="space-y-1.5 text-[12px] capitalize text-[#aaa]"
                          key={key}
                        >
                          <span className="block">
                            {key === "reference"
                              ? "Bank reference / UTR"
                              : key}
                          </span>
                          <select
                            className={fieldClass}
                            value={columns[key]}
                            onChange={(event) => {
                              setColumns((previous) => ({
                                ...previous,
                                [key]: Number(event.target.value),
                              }));
                              setNormalized(null);
                              setExtractionConfirmed(false);
                            }}
                          >
                            <option value={-1}>Not present</option>
                            {draft.headers.map((header, index) => (
                              <option key={index} value={index}>
                                {index + 1}. {header || "Unnamed column"}
                              </option>
                            ))}
                          </select>
                        </label>
                      )
                    )}
                    <label className="space-y-1.5 text-[12px] text-[#aaa]">
                      <span className="block">Date order</span>
                      <select
                        className={fieldClass}
                        value={dateOrder}
                        onChange={(event) => {
                          setDateOrder(event.target.value as "DMY" | "MDY");
                          setNormalized(null);
                          setExtractionConfirmed(false);
                        }}
                      >
                        <option value="DMY">Day / month / year</option>
                        <option value="MDY">Month / day / year</option>
                      </select>
                    </label>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-[#1e1e1e]">
                    <table className="w-full text-left text-[12px]">
                      <thead className="bg-[#0f0f0f] text-[#888]">
                        <tr>
                          {draft.headers.map((header, index) => (
                            <th
                              className="border-b border-[#1e1e1e] px-3 py-2 font-medium"
                              key={index}
                            >
                              {header}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {draft.rows.slice(0, 8).map((row, index) => (
                          <tr key={index} className="hover:bg-[#1a1a1a]/50">
                            {row.map((cell, column) => (
                              <td
                                key={column}
                                className="max-w-xs border-b border-[#1a1a1a] px-3 py-2 text-[#ccc]"
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <details
                open={!draft.headers.length}
                className="rounded-lg border border-[#1e1e1e] bg-[#0f0f0f] px-4 py-3"
              >
                <summary className="cursor-pointer text-[13px] font-medium text-[#e5e5e5]">
                  Extracted text and corrected CSV
                </summary>
                <pre className="mt-3 max-h-52 overflow-auto whitespace-pre-wrap rounded-md border border-[#1e1e1e] bg-[#0a0a0a] p-3 text-[12px] text-[#aaa]">
                  {draft.sourceText}
                </pre>
                <p className="my-3 text-[12px] text-[#888]">
                  If columns or wrapped lines were not read correctly, paste corrected CSV using this exact header:{" "}
                  <code className="rounded bg-[#1a1a1a] px-1.5 py-0.5 text-[#e5e5e5]">
                    Date,Description,Credit,Debit,Bank Reference
                  </code>
                  .
                </p>
                <textarea
                  className={fieldClass + " min-h-36 font-mono"}
                  value={correctedCsv}
                  onChange={(event) => {
                    setCorrectedCsv(event.target.value);
                    setNormalized(null);
                    setExtractionConfirmed(false);
                  }}
                  placeholder={
                    "Date,Description,Credit,Debit,Bank Reference\n07/10/2026,UPI BREEZE BZ27ABCDEFGHJK,800.00,,627912345678"
                  }
                />
                <button
                  type="button"
                  className={secondaryButtonClass + " mt-3"}
                  disabled={Boolean(busy) || !correctedCsv.trim()}
                  onClick={() => void previewStatement(true)}
                >
                  Preview corrected CSV
                </button>
              </details>

              {draft.headers.length > 0 && (
                <button
                  type="button"
                  className={primaryButtonClass}
                  disabled={Boolean(busy)}
                  onClick={() => void previewStatement()}
                >
                  Validate mapped rows
                </button>
              )}

              {normalized && (
                <div className="space-y-4 rounded-lg border border-[#1e1e1e] bg-[#0f0f0f] p-4">
                  <p className="text-[13px] text-[#ccc]">
                    <strong className="text-[#e5e5e5]">
                      {normalized.transactionCount}
                    </strong>{" "}
                    transactions · {normalized.errorCount} invalid rows ·{" "}
                    {normalized.ignored} zero/summary rows ignored. Showing{" "}
                    {normalized.transactionCount ? normalized.offset + 1 : 0}–
                    {Math.min(
                      normalized.offset + 100,
                      normalized.transactionCount
                    )}
                    .
                  </p>

                  {normalized.errors.length > 0 && (
                    <Alert variant="destructive">
                      <AlertCircle />
                      <AlertTitle>
                        {normalized.errors.length} invalid row
                        {normalized.errors.length === 1 ? "" : "s"}
                      </AlertTitle>
                      <AlertDescription>
                        {normalized.errors.map((rowErr) => (
                          <p key={rowErr.row}>
                            Row {rowErr.row}: {rowErr.message}
                          </p>
                        ))}
                      </AlertDescription>
                    </Alert>
                  )}

                  <div className="overflow-x-auto rounded-lg border border-[#1e1e1e]">
                    <table className="w-full text-left text-[13px]">
                      <thead className="bg-[#141414] text-[11px] uppercase tracking-wider text-[#666]">
                        <tr>
                          {[
                            "Row",
                            "Date",
                            "Direction",
                            "Amount",
                            "Bank reference",
                            "Order code",
                          ].map((label) => (
                            <th
                              className="border-b border-[#1e1e1e] px-3 py-2 font-medium"
                              key={label}
                            >
                              {label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {normalized.normalized.map((row) => (
                          <tr
                            key={row.sourceRow}
                            className="hover:bg-[#1a1a1a]/50"
                          >
                            <td className="border-b border-[#1a1a1a] px-3 py-2 text-[#888]">
                              {row.sourceRow}
                            </td>
                            <td className="border-b border-[#1a1a1a] px-3 py-2 text-[#ccc]">
                              {row.bookedAt.slice(0, 10)}
                            </td>
                            <td className="border-b border-[#1a1a1a] px-3 py-2">
                              <span
                                className={
                                  row.direction === "CREDIT"
                                    ? "text-emerald-400"
                                    : "text-red-400"
                                }
                              >
                                {row.direction}
                              </span>
                            </td>
                            <td className="border-b border-[#1a1a1a] px-3 py-2 font-medium text-[#e5e5e5]">
                              ₹{(Number(row.amountPaise) / 100).toFixed(2)}
                            </td>
                            <td className="border-b border-[#1a1a1a] px-3 py-2 font-mono text-[12px] text-[#ccc]">
                              {row.bankReference || (
                                <span className="text-amber-300">
                                  Missing — review
                                </span>
                              )}
                            </td>
                            <td className="border-b border-[#1a1a1a] px-3 py-2 font-mono text-[12px] text-[#ccc]">
                              {row.orderReferences.join(", ") || "Not present"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {normalized.transactionCount > 100 && (
                    <div className="flex gap-3">
                      <button
                        type="button"
                        className={secondaryButtonClass}
                        disabled={Boolean(busy) || normalized.offset === 0}
                        onClick={() =>
                          void previewStatement(
                            false,
                            Math.max(0, normalized.offset - 100)
                          )
                        }
                      >
                        Previous 100 rows
                      </button>
                      <button
                        type="button"
                        className={secondaryButtonClass}
                        disabled={
                          Boolean(busy) ||
                          normalized.offset + 100 >= normalized.transactionCount
                        }
                        onClick={() =>
                          void previewStatement(false, normalized.offset + 100)
                        }
                      >
                        Next 100 rows
                      </button>
                    </div>
                  )}

                  <div className="space-y-2 pt-1">
                    <label className="flex items-start gap-2.5 text-[13px] text-[#ccc]">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 rounded border-[#333] bg-[#0a0a0a]"
                        checked={accountConfirmed}
                        onChange={(event) =>
                          setAccountConfirmed(event.target.checked)
                        }
                      />
                      <span>
                        This is the bank statement for {selected?.label}, account ending {selected?.accountLast4}.
                      </span>
                    </label>
                    <label className="flex items-start gap-2.5 text-[13px] text-[#ccc]">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 rounded border-[#333] bg-[#0a0a0a]"
                        checked={extractionConfirmed}
                        onChange={(event) =>
                          setExtractionConfirmed(event.target.checked)
                        }
                      />
                      <span>
                        I checked all extracted rows, references, dates, and credit/debit amounts against the original statement.
                      </span>
                    </label>
                  </div>

                  <p className="text-[12px] text-[#888]">
                    Importing starts automatic matching. Exact eligible credits confirm orders; conflicts and missing references stay for review.
                  </p>
                  <button
                    type="button"
                    className={primaryButtonClass}
                    disabled={
                      Boolean(busy) ||
                      draft.reviewed ||
                      !accountConfirmed ||
                      !extractionConfirmed ||
                      normalized.errorCount > 0 ||
                      normalized.transactionCount === 0
                    }
                    onClick={() => void importStatement()}
                  >
                    {busy === "import"
                      ? "Importing and matching…"
                      : draft.reviewed
                        ? "Statement already imported"
                        : "Import and automatically match payments"}
                  </button>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  className={secondaryButtonClass}
                  disabled={
                    Boolean(busy) ||
                    !draft.rows.length ||
                    (!jevConfigured && !previewOnly)
                  }
                  onClick={() =>
                    void runAction(async () => {
                      if (previewOnly) {
                        setJevNotice(
                          "Preview: Clef/Jev supplies a review suggestion; it cannot approve an order."
                        );
                        return;
                      }
                      const result = await post(
                        "/api/breeze-admin/payments/statements",
                        {
                          action: "jev",
                          statementId: draft.statementId,
                          rowIndex: 0,
                          correctedCsv: correctedCsv || undefined,
                        }
                      );
                      setJevNotice(
                        result.enabled
                          ? `First row: ${result.classification}, confidence ${(result.confidence * 100).toFixed(1)}%, ${result.inputTokens} input tokens (${result.providerModel}). Suggestion only.`
                          : result.message
                      );
                    })
                  }
                >
                  Ask {activeAssistant} about the first extracted row
                </button>
                {jevNotice ? (
                  <Alert variant="info">
                    <Info />
                    <AlertTitle>{activeAssistant} review</AlertTitle>
                    <AlertDescription>{jevNotice}</AlertDescription>
                  </Alert>
                ) : (
                  <p className="text-[12px] text-[#666]">
                    {jevConfigured
                      ? `${activeAssistant} is configured (${jevModel}). Review suggestions never override exact matching rules.`
                      : "Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (Clef) in the server environment to enable optional review suggestions."}
                  </p>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Payment queue */}
        <section className={sectionClass}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold text-[#e5e5e5]">
                Payment queue
              </h2>
              <p className="mt-0.5 text-[12px] text-[#666]">
                Latest 100 orders and reconciliation status
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                className="rounded-md border border-[#262626] bg-[#0a0a0a] px-3 py-1.5 text-[13px] text-[#e5e5e5]"
                aria-label="Filter orders"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              >
                <option value="ALL">Latest 100 orders</option>
                <option value="PENDING">Awaiting confirmation</option>
                <option value="REVIEW">Needs review</option>
                <option value="APPROVED">Approved</option>
              </select>
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={Boolean(busy)}
                onClick={() => void runAction(reload)}
              >
                Refresh
              </button>
            </div>
          </div>

          <div className="my-4 flex flex-wrap gap-2">
            {accounts.map((account) => (
              <button
                type="button"
                key={account.id}
                className={secondaryButtonClass}
                disabled={Boolean(busy)}
                onClick={() => void runAction(() => runMatching(account.id))}
              >
                Recheck {account.label}
              </button>
            ))}
            <button
              type="button"
              className={secondaryButtonClass}
              disabled={Boolean(busy)}
              onClick={() =>
                void runAction(async () => {
                  if (previewOnly) {
                    setNotice({
                      variant: "info",
                      title: "Preview email check",
                      message: "Preview: no emails sent.",
                    });
                    return;
                  }
                  const result = await post("/api/breeze-admin/payments", {
                    action: "emails",
                  });
                  setNotice({
                    variant: result.configured ? "success" : "warning",
                    title: result.configured
                      ? "Email queue processed"
                      : "Email not configured",
                    message: result.configured
                      ? `${result.sent} emails sent; ${result.failed} failed.`
                      : "Configure email credentials to send queued confirmations.",
                  });
                  await reload();
                })
              }
            >
              Send queued emails
            </button>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#1e1e1e]">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#0f0f0f] text-[11px] uppercase tracking-wider text-[#666]">
                <tr>
                  {[
                    "Order / customer",
                    "Account / amount",
                    "Status / evidence",
                    "Review",
                  ].map((label) => (
                    <th
                      className="border-b border-[#1e1e1e] px-3 py-2.5 font-medium"
                      key={label}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleOrders.map((order) => (
                  <tr
                    key={order.token}
                    className="align-top transition-colors hover:bg-[#1a1a1a]/40"
                  >
                    <td className="border-b border-[#1a1a1a] px-3 py-3">
                      <p className="font-mono font-semibold text-[#e5e5e5]">
                        {order.paymentReference || "Legacy order"}
                      </p>
                      <p className="mt-1 text-[#d4d4d4]">{order.name}</p>
                      <p className="text-[12px] text-[#666]">{order.email}</p>
                    </td>
                    <td className="border-b border-[#1a1a1a] px-3 py-3">
                      <p className="text-[#ccc]">
                        {order.paymentAccount?.label || "Legacy account"}
                      </p>
                      <p className="mt-1 font-medium text-emerald-400">
                        ₹{order.amount}
                      </p>
                    </td>
                    <td className="border-b border-[#1a1a1a] px-3 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusBadge(order)}`}
                      >
                        {order.paymentStatus.replaceAll("_", " ")}
                      </span>
                      {order.paymentReviewReason && (
                        <p className="mt-1.5 text-[12px] text-amber-300/90">
                          {order.paymentReviewReason}
                        </p>
                      )}
                      {order.jevLabels?.map((jev, index) => {
                        const labeler = jev.model?.startsWith("cloudflare:")
                          ? "Clef"
                          : "Jev";
                        return (
                          <p
                            key={index}
                            className="mt-1 text-[12px] text-sky-300"
                            title={`${labeler} suggestion only${jev.model ? ` (${jev.model})` : ""}. It never approves or rejects an order.`}
                          >
                            {labeler} suggests:{" "}
                            <span className="font-semibold">{jev.label}</span> (
                            {(jev.confidence * 100).toFixed(0)}%)
                            {jev.bankReference ? (
                              <span className="font-mono">
                                {" "}
                                · {jev.bankReference}
                              </span>
                            ) : null}
                          </p>
                        );
                      })}
                      <p className="mt-2 font-mono text-[12px] text-[#888]">
                        Bank:{" "}
                        {order.bankReference ||
                          order.claimedBankReference ||
                          "Not supplied"}
                      </p>
                      <details className="mt-2 text-[12px] text-[#888]">
                        <summary className="cursor-pointer hover:text-[#ccc]">
                          Audit and email status
                        </summary>
                        <div className="mt-1.5 space-y-1 pl-2">
                          {order.paymentAudits.map((audit, index) => (
                            <p key={index}>
                              {audit.action} ·{" "}
                              {new Date(audit.createdAt).toLocaleString(
                                "en-IN"
                              )}
                            </p>
                          ))}
                          {order.paymentEmails.map((email) => (
                            <div
                              key={email.kind}
                              className="flex flex-wrap items-center gap-2"
                            >
                              <p
                                className={
                                  email.status === "FAILED"
                                    ? "text-red-400"
                                    : "text-emerald-400"
                                }
                              >
                                {email.kind}: {email.status}
                              </p>
                              {email.status === "FAILED" && (
                                <button
                                  type="button"
                                  className="text-[#e5e5e5] underline hover:text-white disabled:opacity-40"
                                  disabled={Boolean(busy)}
                                  onClick={() =>
                                    void runAction(async () => {
                                      const result = await post(
                                        "/api/breeze-admin/payments",
                                        {
                                          action: "retryEmail",
                                          token: order.token,
                                          kind: email.kind,
                                        }
                                      );
                                      setNotice({
                                        variant: result.emailSent
                                          ? "success"
                                          : "warning",
                                        title: result.emailSent
                                          ? "Email sent"
                                          : "Email retry failed",
                                        message: result.emailSent
                                          ? "Email sent."
                                          : result.emailError ||
                                            "Could not send email.",
                                      });
                                      await reload();
                                    })
                                  }
                                >
                                  Retry email
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </details>
                    </td>
                    <td className="border-b border-[#1a1a1a] px-3 py-3 text-[12px]">
                      <Link
                        className="text-[#d4d4d4] underline hover:text-white"
                        href={
                          previewOnly
                            ? "/payments/preview"
                            : `/checkout?token=${order.token}`
                        }
                      >
                        View checkout
                      </Link>
                      {order.approved && !previewOnly && (
                        <Link
                          className="mt-2 block text-emerald-400 underline hover:text-emerald-300"
                          href={`/reciept/${order.token}`}
                        >
                          Receipt
                        </Link>
                      )}
                      {!order.approved && !order.rejected && !previewOnly && (
                        <Link
                          className="mt-2 block text-amber-300 underline hover:text-amber-200"
                          href="/admin/breeze-admin"
                        >
                          Review proof / approve manually
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visibleOrders.length && (
              <p className="py-8 text-center text-[13px] text-[#555]">
                No orders in this view.
              </p>
            )}
          </div>
        </section>

        {/* Recent statement imports */}
        {statements.length > 0 && (
          <section className={sectionClass}>
            <h2 className="text-[15px] font-semibold text-[#e5e5e5]">
              Recent statement imports
            </h2>
            <ul className="mt-3 space-y-2 text-[13px] text-[#aaa]">
              {statements.map((statement) => (
                <li
                  key={statement.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#1e1e1e] bg-[#0f0f0f] px-3 py-2"
                >
                  <span>
                    <strong className="text-[#e5e5e5]">
                      {statement.filename}
                    </strong>{" "}
                    · {statement.account.label}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                      statement.reviewed
                        ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                        : "border-amber-500/25 bg-amber-500/10 text-amber-300"
                    }`}
                  >
                    {statement.reviewed ? "Imported" : "Draft preview"}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </fieldset>

      {/* Confirm note-matching dialog (replaces browser window.confirm) */}
      <AlertDialog
        open={Boolean(verifyNotesTarget)}
        onOpenChange={(open) => {
          if (!open) setVerifyNotesTarget(null);
        }}
      >
        <AlertDialogContent
          className="max-w-[440px] gap-0 p-0"
          style={{
            background: "#141414",
            border: "1px solid #1e1e1e",
            color: "#e5e5e5",
          }}
        >
          <AlertDialogHeader
            className="px-5 py-4"
            style={{ borderBottom: "1px solid #1e1e1e" }}
          >
            <AlertDialogTitle
              className="text-[15px] font-semibold"
              style={{ color: "#e5e5e5" }}
            >
              Confirm order-note test
            </AlertDialogTitle>
            <AlertDialogDescription
              className="mt-1 text-[12px] leading-relaxed"
              style={{ color: "#888" }}
            >
              Have you checked a real payment from each supported UPI app and found its COMPLETE Breeze order reference in{" "}
              <strong style={{ color: "#e5e5e5" }}>
                {verifyNotesTarget?.label}
              </strong>
              &apos;s bank statement? Enabling this allows automatic order-note matching.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter
            className="gap-2 px-5 py-3"
            style={{ borderTop: "1px solid #1e1e1e" }}
          >
            <AlertDialogCancel
              className="h-8 cursor-pointer rounded-md text-[13px] font-medium"
              style={{
                background: "transparent",
                border: "1px solid #262626",
                color: "#888",
              }}
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="h-8 cursor-pointer rounded-md text-[13px] font-medium"
              style={{ background: "#e5e5e5", color: "#0a0a0a" }}
              onClick={() => {
                const target = verifyNotesTarget;
                setVerifyNotesTarget(null);
                if (target) void accountAction(target, "verifyNotes");
              }}
            >
              Confirm note test
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
