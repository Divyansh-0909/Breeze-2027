"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Info,
  Mail,
  PanelRightOpen,
  Plus,
  RefreshCw,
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
import { Badge, type BadgeProps } from "@/components/ui/badge";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  ComboboxValue,
} from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import PaymentsDashboardSkeleton from "@/components/breeze-admin/PaymentsDashboardSkeleton";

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
  paymentAccountId?: string | null;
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
type FilterTab = "ALL" | "PENDING" | "REVIEW" | "APPROVED";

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
  "admin-squircle-sm w-full border border-[#262626] bg-[#0a0a0a] px-3 py-2 text-[13px] text-[#e5e5e5] placeholder:text-[#555] focus:border-[#444] focus:outline-none";
const primaryButtonClass =
  "admin-squircle-sm inline-flex items-center justify-center gap-1.5 bg-[#e5e5e5] px-3.5 py-1.5 text-[12px] font-medium text-[#0a0a0a] transition-colors hover:bg-[#d4d4d4] disabled:cursor-not-allowed disabled:opacity-40";
const secondaryButtonClass =
  "admin-squircle-sm inline-flex items-center justify-center gap-1.5 border border-[#262626] bg-[#1a1a1a] px-3 py-1.5 text-[12px] font-medium text-[#d4d4d4] transition-colors hover:border-[#333] hover:bg-[#222] disabled:cursor-not-allowed disabled:opacity-40";
const ALL_ACCOUNTS_OPTION = "__all__";
const panelClass =
  "admin-squircle-panel min-w-0 border border-[#1e1e1e] bg-[#141414] p-5";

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
  paymentAccountId: sampleAccount.id,
  paymentAccount: { label: sampleAccount.label },
  paymentEmails: [],
  paymentAudits: [],
};

function orderStatusBadge(order: Order): {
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
  const readable = order.paymentStatus.replaceAll("_", " ").toLowerCase();
  return {
    variant: "secondary",
    label: readable.charAt(0).toUpperCase() + readable.slice(1),
  };
}

export default function PaymentsDashboard({
  previewOnly = false,
}: {
  previewOnly?: boolean;
}) {
  const [loaded, setLoaded] = useState(previewOnly);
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
  const [recheckAccountId, setRecheckAccountId] =
    useState<string>(ALL_ACCOUNTS_OPTION);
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
  const [filter, setFilter] = useState<FilterTab>("ALL");
  const [accountsSheetOpen, setAccountsSheetOpen] = useState(false);
  const [selectedOrderToken, setSelectedOrderToken] = useState<string | null>(
    null
  );
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [resumeAccountsAfterModal, setResumeAccountsAfterModal] =
    useState(false);
  const [accountFormError, setAccountFormError] = useState("");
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
    setRecheckAccountId((current) => {
      if (
        current === ALL_ACCOUNTS_OPTION ||
        loadedAccounts.some((a) => a.id === current)
      ) {
        return current;
      }
      return ALL_ACCOUNTS_OPTION;
    });
  }, [previewOnly, request]);

  useEffect(() => {
    if (previewOnly) return;
    void reload()
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to load payments.")
      )
      .finally(() => setLoaded(true));
  }, [previewOnly, reload]);

  const post = (url: string, body: unknown, method = "POST") =>
    request(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  function openAddAccountDialog(fromSheet: boolean) {
    setAccountFormError("");
    setResumeAccountsAfterModal(fromSheet);
    if (fromSheet) setAccountsSheetOpen(false);
    setAddAccountOpen(true);
  }

  function closeAddAccountDialog() {
    setAddAccountOpen(false);
    setAccountFormError("");
    if (resumeAccountsAfterModal) {
      setResumeAccountsAfterModal(false);
      setAccountsSheetOpen(true);
    }
  }

  function openVerifyNotesDialog(account: Account, fromSheet: boolean) {
    setResumeAccountsAfterModal(fromSheet);
    if (fromSheet) setAccountsSheetOpen(false);
    setVerifyNotesTarget(account);
  }

  function closeVerifyNotesDialog() {
    setVerifyNotesTarget(null);
    if (resumeAccountsAfterModal) {
      setResumeAccountsAfterModal(false);
      setAccountsSheetOpen(true);
    }
  }

  async function addAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy("account");
    setError("");
    setAccountFormError("");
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
      closeAddAccountDialog();
      setNotice({
        variant: "success",
        title: previewOnly ? "Preview account added" : "Account saved",
        message: previewOnly
          ? "Preview account added locally."
          : "Account saved. Set it as active when you want to receive new orders on it.",
      });
    } catch (err) {
      setAccountFormError(
        err instanceof Error ? err.message : "Failed to save account."
      );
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
          "Account updated. Existing orders still point to their original bank account.",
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
      warnings: ["Sample bank statement for preview only."],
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
              title: "File already uploaded",
              message:
                "This statement was uploaded earlier. You can recheck matches without creating duplicate transactions.",
            }
          : {
              variant: "info",
              title: "Statement loaded",
              message:
                "Match the bank columns below and check the rows before importing.",
            }
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not upload statement."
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
        err instanceof Error ? err.message : "Could not read statement rows."
      );
    } finally {
      setBusy("");
    }
  }

  async function runMatching(accountIds: string | string[]) {
    const ids = (Array.isArray(accountIds) ? accountIds : [accountIds]).filter(
      Boolean
    );
    if (ids.length === 0) return;
    if (previewOnly) {
      setNotice({
        variant: "info",
        title: "Preview check complete",
        message:
          "Preview only: a matching ₹800 incoming payment with an order code would be eligible once statement note matching is verified. No real order was changed.",
      });
      return;
    }
    let approved = 0,
      review = 0,
      waiting = 0,
      jevLabelled = 0,
      jevError = "";
    for (const targetAccountId of ids) {
      let afterToken: string | undefined;
      do {
        const result = await post("/api/breeze-admin/payments", {
          action: "reconcile",
          accountId: targetAccountId,
          afterToken,
        });
        approved += result.approved;
        review += result.review;
        waiting += result.waiting;
        setNotice({
          variant: "info",
          title: "Checking matches",
          message: `${approved} approved · ${review} need manual review · ${waiting} still waiting for statement`,
        });
        afterToken = result.hasMore ? result.nextCursor : undefined;
        if (result.jev) {
          if (result.jev.error) jevError = result.jev.error;
          else if (result.jev.labelled) jevLabelled += result.jev.labelled;
        }
      } while (afterToken);
    }
    const jevNote = jevError
      ? ` ${activeAssistant} suggestions paused: ${jevError}`
      : jevLabelled > 0
        ? ` ${activeAssistant} added suggestions for ${jevLabelled} review entr${jevLabelled === 1 ? "y" : "ies"}.`
        : "";
    const email = await post("/api/breeze-admin/payments", {
      action: "emails",
    });
    setNotice({
      variant: approved > 0 ? "success" : "info",
      title: "Matching complete",
      message: `${approved} approved · ${review} need review · ${waiting} waiting. ${email.configured ? `${email.sent} confirmation email(s) sent; others remain pending.` : "Email sending is not set up; confirmations remain pending."}${jevNote}`,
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
        message: `${result.imported} new transactions saved · ${result.duplicates} duplicates skipped · ${result.conflicts} held for manual review.`,
      });
      await runMatching(result.accountId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not import statement."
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

  if (!loaded && !previewOnly) {
    return <PaymentsDashboardSkeleton />;
  }

  const activeAssistant = jevModel?.startsWith("cloudflare:") ? "Clef" : "Jev";
  const selected = accounts.find(
    (account) => account.id === (draft?.accountId || accountId)
  );
  const activeAccount = accounts.find((account) => account.active);
  const selectedRecheckAccount =
    recheckAccountId === ALL_ACCOUNTS_OPTION
      ? null
      : accounts.find((account) => account.id === recheckAccountId) || null;
  const awaitingCount = orders.filter(
    (order) => !order.approved && !order.rejected
  ).length;
  const reviewCount = orders.filter((order) =>
    order.paymentStatus.includes("REVIEW")
  ).length;
  const approvedCount = orders.filter((order) => order.approved).length;
  const accountOrders = selectedRecheckAccount
    ? orders.filter((order) =>
        order.paymentAccountId
          ? order.paymentAccountId === selectedRecheckAccount.id
          : order.paymentAccount?.label === selectedRecheckAccount.label
      )
    : orders;
  const queueAwaitingCount = accountOrders.filter(
    (order) => !order.approved && !order.rejected
  ).length;
  const queueReviewCount = accountOrders.filter((order) =>
    order.paymentStatus.includes("REVIEW")
  ).length;
  const queueApprovedCount = accountOrders.filter(
    (order) => order.approved
  ).length;
  const visibleOrders = accountOrders.filter(
    (order) =>
      filter === "ALL" ||
      (filter === "REVIEW"
        ? order.paymentStatus.includes("REVIEW")
        : filter === "APPROVED"
          ? order.approved
          : !order.approved && !order.rejected)
  );

  const tabs: {
    key: FilterTab;
    label: string;
    count: number;
    accent: string;
  }[] = [
    { key: "ALL", label: "All", count: accountOrders.length, accent: "#e5e5e5" },
    {
      key: "PENDING",
      label: "Pending",
      count: queueAwaitingCount,
      accent: "#fbbf24",
    },
    {
      key: "REVIEW",
      label: "Review",
      count: queueReviewCount,
      accent: "#f87171",
    },
    {
      key: "APPROVED",
      label: "Approved",
      count: queueApprovedCount,
      accent: "#34d399",
    },
  ];

  const selectedOrder =
    orders.find((order) => order.token === selectedOrderToken) ?? null;

  const hasOpenOverlay =
    accountsSheetOpen ||
    Boolean(selectedOrder) ||
    addAccountOpen ||
    Boolean(verifyNotesTarget);

  function renderStatusAlerts() {
    if (!error && !notice) return null;
    return (
      <div className="space-y-2">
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
                className="admin-squircle-xs p-1 text-red-300/80 transition-colors hover:bg-red-500/15 hover:text-red-200"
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
                className="admin-squircle-xs p-1 opacity-75 transition-colors hover:bg-white/10 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </AlertAction>
          </Alert>
        )}
      </div>
    );
  }

  function renderAccountCard(account: Account, fromSheet = false) {
    return (
      <div
        key={account.id}
        className="admin-squircle-card border p-3.5 transition-colors"
        style={{
          background: "#0f0f0f",
          borderColor: account.active ? "rgba(52,211,153,0.35)" : "#222",
        }}
      >
        {/* Compact horizontal top line: Label + order count | Active + Note badges */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <strong className="truncate text-[13px] font-semibold text-[#e5e5e5]">
              {account.label}
            </strong>
            {typeof account._count?.transactions === "number" && (
              <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                {account._count.transactions} order
                {account._count.transactions === 1 ? "" : "s"}
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant={account.active ? "success" : "secondary"}
              className="text-[10px]"
            >
              {account.active ? "Active" : "Paused"}
            </Badge>
            <Badge
              variant={account.noteMatchingVerified ? "success" : "warning"}
              className="text-[10px]"
            >
              {account.noteMatchingVerified
                ? "Order notes verified"
                : "Needs note check"}
            </Badge>
          </div>
        </div>

        {/* Compact horizontal bottom row: Bank/UPI details | Action buttons */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-[12px] text-[#ccc]">
              {account.bankName} · •••• {account.accountLast4}
            </p>
            <p className="mt-0.5 break-all font-mono text-[11px] text-[#777]">
              {account.payeeName} · {account.upiId}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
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
              {account.active ? "Pause account" : "Set as active"}
            </button>
            <button
              type="button"
              className={secondaryButtonClass}
              disabled={Boolean(busy)}
              title={
                account.noteMatchingVerified
                  ? "Stop matching orders using UPI remarks/notes"
                  : "Confirm whether order codes appear on this bank statement"
              }
              onClick={() => {
                if (account.noteMatchingVerified) {
                  void accountAction(account, "disableNotes");
                } else {
                  openVerifyNotesDialog(account, fromSheet);
                }
              }}
            >
              {account.noteMatchingVerified
                ? "Turn off note match"
                : "Verify statement notes"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  function renderStatementImporter() {
    return (
      <>
        <form onSubmit={uploadStatement} className="mt-4 space-y-3">
          <div className="space-y-1 text-[12px] text-[#aaa]">
            <span className="block">Bank account</span>
            <Select
              value={accountId || undefined}
              onValueChange={(nextValue) => {
                setAccountId(nextValue);
                setDraft(null);
                setNormalized(null);
              }}
              required
            >
              <SelectTrigger aria-label="Bank account" className="h-[34px]">
                <SelectValue placeholder="Choose account" />
              </SelectTrigger>
              <SelectContent>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.label} · {account.bankName} · {account.accountLast4}
                    {account.active ? " (Active)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {!previewOnly && (
            <label className="block space-y-1 text-[12px] text-[#aaa]">
              <span className="block">Bank statement file (CSV or PDF)</span>
              <input
                type="file"
                name="file"
                accept=".csv,.pdf,text/csv,application/pdf"
                required
                className="admin-squircle-sm admin-squircle-file block w-full border border-[#262626] bg-[#0a0a0a] px-3 py-1.5 text-[12px] text-[#aaa] file:mr-3 file:border-0 file:bg-[#1e1e1e] file:px-2.5 file:py-1 file:text-[11px] file:font-medium file:text-[#e5e5e5]"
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
                ? "Reading file…"
                : "Upload & preview rows"}
            </button>
          )}
        </form>

        {draft && (
          <div className="mt-5 space-y-4 border-t border-[#1e1e1e] pt-4">
            <Alert variant="warning">
              <AlertTriangle />
              <AlertTitle>
                Confirm this is the right account: {selected?.label} ·{" "}
                {selected?.bankName} · {selected?.accountLast4}
              </AlertTitle>
              <AlertDescription>
                {draft.warnings.length > 0 ? (
                  draft.warnings.map((warning) => (
                    <p key={warning}>{warning}</p>
                  ))
                ) : (
                  <p>
                    Check the columns and values below against your downloaded
                    statement.
                  </p>
                )}
              </AlertDescription>
            </Alert>

            {draft.headers.length > 0 && (
              <>
                <p className="text-[12px] text-[#888]">
                  {draft.rowCount} row{draft.rowCount === 1 ? "" : "s"} found.
                  Match the bank&apos;s columns below before importing.
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {(Object.keys(columns) as (keyof ColumnMap)[]).map((key) => {
                    const label =
                      key === "reference" ? "UTR / Bank reference" : key;
                    return (
                      <div
                        className="space-y-1 text-[11px] capitalize text-[#aaa]"
                        key={key}
                      >
                        <span className="block">{label}</span>
                        <Select
                          value={String(columns[key])}
                          onValueChange={(nextValue) => {
                            setColumns((previous) => ({
                              ...previous,
                              [key]: Number(nextValue),
                            }));
                            setNormalized(null);
                            setExtractionConfirmed(false);
                          }}
                        >
                          <SelectTrigger
                            aria-label={label}
                            className="h-[34px]"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="-1">Not in statement</SelectItem>
                            {draft.headers.map((header, index) => (
                              <SelectItem key={index} value={String(index)}>
                                {index + 1}. {header || "Unnamed column"}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  })}
                  <div className="space-y-1 text-[11px] text-[#aaa]">
                    <span className="block">Date format</span>
                    <Select
                      value={dateOrder}
                      onValueChange={(nextValue) => {
                        setDateOrder(nextValue as "DMY" | "MDY");
                        setNormalized(null);
                        setExtractionConfirmed(false);
                      }}
                    >
                      <SelectTrigger
                        aria-label="Date format"
                        className="h-[34px]"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="DMY">DD/MM/YYYY (India)</SelectItem>
                        <SelectItem value="MDY">MM/DD/YYYY (US)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="admin-squircle-card overflow-x-auto border border-[#1e1e1e]">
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
              className="admin-squircle-card border border-[#1e1e1e] bg-[#0f0f0f] px-3.5 py-2.5"
            >
              <summary className="cursor-pointer text-[12px] font-medium text-[#e5e5e5]">
                Raw statement text &amp; manual CSV fix
              </summary>
              <pre className="admin-squircle-sm mt-3 max-h-48 overflow-auto whitespace-pre-wrap border border-[#1e1e1e] bg-[#0a0a0a] p-3 text-[11px] text-[#aaa]">
                {draft.sourceText}
              </pre>
              <p className="my-2.5 text-[11px] text-[#888]">
                If columns didn&apos;t read cleanly, paste fixed CSV rows using
                this header:{" "}
                <code className="rounded bg-[#1a1a1a] px-1.5 py-0.5 text-[#e5e5e5]">
                  Date,Description,Credit,Debit,Bank Reference
                </code>
              </p>
              <textarea
                className={fieldClass + " min-h-32 font-mono text-[12px]"}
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
                className={secondaryButtonClass + " mt-2.5"}
                disabled={Boolean(busy) || !correctedCsv.trim()}
                onClick={() => void previewStatement(true)}
              >
                Apply fixed CSV
              </button>
            </details>

            {draft.headers.length > 0 && (
              <button
                type="button"
                className={primaryButtonClass}
                disabled={Boolean(busy)}
                onClick={() => void previewStatement()}
              >
                Check &amp; preview rows
              </button>
            )}

            {normalized && (
              <div className="admin-squircle-card space-y-3.5 border border-[#1e1e1e] bg-[#0f0f0f] p-3.5">
                <p className="text-[12px] text-[#ccc]">
                  <strong className="text-[#e5e5e5]">
                    {normalized.transactionCount}
                  </strong>{" "}
                  transactions · {normalized.errorCount} errors ·{" "}
                  {normalized.ignored} skipped (showing{" "}
                  {normalized.transactionCount ? normalized.offset + 1 : 0}–
                  {Math.min(
                    normalized.offset + 100,
                    normalized.transactionCount
                  )}
                  )
                </p>

                {normalized.errors.length > 0 && (
                  <Alert variant="destructive">
                    <AlertCircle />
                    <AlertTitle>
                      {normalized.errors.length} row error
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

                <div className="admin-squircle-sm overflow-x-auto border border-[#1e1e1e]">
                  <table className="w-full text-left text-[12px]">
                    <thead className="bg-[#141414] text-[10px] uppercase tracking-wider text-[#666]">
                      <tr>
                        {[
                          "Row",
                          "Date",
                          "Type",
                          "Amount",
                          "UTR / Bank ref",
                          "Order code",
                        ].map((label) => (
                          <th
                            className="border-b border-[#1e1e1e] px-2.5 py-2 font-medium"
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
                          <td className="border-b border-[#1a1a1a] px-2.5 py-2 text-[#888]">
                            {row.sourceRow}
                          </td>
                          <td className="border-b border-[#1a1a1a] px-2.5 py-2 text-[#ccc]">
                            {row.bookedAt.slice(0, 10)}
                          </td>
                          <td className="border-b border-[#1a1a1a] px-2.5 py-2">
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
                          <td className="border-b border-[#1a1a1a] px-2.5 py-2 font-medium text-[#e5e5e5]">
                            ₹{(Number(row.amountPaise) / 100).toFixed(2)}
                          </td>
                          <td className="border-b border-[#1a1a1a] px-2.5 py-2 font-mono text-[11px] text-[#ccc]">
                            {row.bankReference || (
                              <span className="text-amber-300">Missing</span>
                            )}
                          </td>
                          <td className="border-b border-[#1a1a1a] px-2.5 py-2 font-mono text-[11px] text-[#ccc]">
                            {row.orderReferences.join(", ") || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {normalized.transactionCount > 100 && (
                  <div className="flex gap-2">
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
                      Previous 100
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
                      Next 100
                    </button>
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  <label className="flex items-start gap-2 text-[12px] text-[#ccc]">
                    <input
                      type="checkbox"
                      className="admin-squircle-xs mt-0.5 h-3.5 w-3.5 border-[#333] bg-[#0a0a0a]"
                      checked={accountConfirmed}
                      onChange={(event) =>
                        setAccountConfirmed(event.target.checked)
                      }
                    />
                    <span>
                      I confirm this bank statement belongs to{" "}
                      {selected?.label} (account ending {selected?.accountLast4}
                      ).
                    </span>
                  </label>
                  <label className="flex items-start gap-2 text-[12px] text-[#ccc]">
                    <input
                      type="checkbox"
                      className="admin-squircle-xs mt-0.5 h-3.5 w-3.5 border-[#333] bg-[#0a0a0a]"
                      checked={extractionConfirmed}
                      onChange={(event) =>
                        setExtractionConfirmed(event.target.checked)
                      }
                    />
                    <span>
                      I checked the dates, amounts, and UTR or order codes
                      against the original statement.
                    </span>
                  </label>
                </div>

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
                    ? "Importing & matching…"
                    : draft.reviewed
                      ? "Already imported"
                      : "Import & match payments"}
                </button>
              </div>
            )}

            <div className="space-y-2">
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
                        "Preview: AI review adds a suggestion note only — it never auto-approves orders."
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
                        ? `Row 1: ${result.classification} (${(result.confidence * 100).toFixed(1)}% confidence · ${result.providerModel}). Suggestion only.`
                        : result.message
                    );
                  })
                }
              >
                Ask {activeAssistant} to inspect row 1
              </button>
              {jevNotice ? (
                <Alert variant="info">
                  <Info />
                  <AlertTitle>{activeAssistant} suggestion</AlertTitle>
                  <AlertDescription>{jevNotice}</AlertDescription>
                </Alert>
              ) : (
                <p className="text-[11px] text-[#666]">
                  {jevConfigured
                    ? `${activeAssistant} AI is ready (${jevModel}). Suggestions never auto-approve orders.`
                    : "Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN to enable optional AI row suggestions."}
                </p>
              )}
            </div>
          </div>
        )}

        {statements.length > 0 && (
          <div className="mt-5 border-t border-[#1e1e1e] pt-4">
            <h3 className="text-[12px] font-semibold text-[#ccc]">
              Recent uploads
            </h3>
            <ul className="mt-2 space-y-1.5 text-[12px] text-[#aaa]">
              {statements.map((statement) => (
                <li
                  key={statement.id}
                  className="admin-squircle-sm flex flex-wrap items-center justify-between gap-2 border border-[#1e1e1e] bg-[#0f0f0f] px-3 py-1.5"
                >
                  <span className="truncate">
                    <strong className="text-[#e5e5e5]">
                      {statement.filename}
                    </strong>{" "}
                    · {statement.account.label}
                  </span>
                  <Badge
                    variant={statement.reviewed ? "success" : "warning"}
                    className="text-[10px]"
                  >
                    {statement.reviewed ? "Imported" : "Not imported yet"}
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 text-[#e5e5e5] sm:px-8">
      <fieldset disabled={!loaded} className="min-w-0 space-y-5">
        {/* Header — styled to match Transactions & Approved Records */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1
              className="text-[18px] font-semibold tracking-[-0.02em]"
              style={{ color: "#e5e5e5" }}
            >
              Bank statement matching
            </h1>
            <p className="mt-0.5 text-[13px]" style={{ color: "#666" }}>
              Manage receiving accounts, import statements, and match orders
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
        <div
          className="admin-squircle-card flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3"
          style={{ background: "#141414", border: "1px solid #1e1e1e" }}
        >
          <div>
            <p
              className="text-[11px] font-medium uppercase tracking-wider"
              style={{ color: "#555" }}
            >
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
            <p
              className="text-[11px] font-medium uppercase tracking-wider"
              style={{ color: "#555" }}
            >
              Pending
            </p>
            <p className="text-[20px] font-semibold" style={{ color: "#fbbf24" }}>
              {awaitingCount}
            </p>
          </div>
          <div className="hidden h-8 w-px bg-[#1e1e1e] sm:block" />
          <div>
            <p
              className="text-[11px] font-medium uppercase tracking-wider"
              style={{ color: "#555" }}
            >
              Needs Review
            </p>
            <p className="text-[20px] font-semibold" style={{ color: "#f87171" }}>
              {reviewCount}
            </p>
          </div>
          <div className="hidden h-8 w-px bg-[#1e1e1e] sm:block" />
          <div>
            <p
              className="text-[11px] font-medium uppercase tracking-wider"
              style={{ color: "#555" }}
            >
              Approved
            </p>
            <p className="text-[20px] font-semibold" style={{ color: "#34d399" }}>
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
              Fictional records only — no database writes or approvals.
            </AlertDescription>
            <AlertAction>
              <Link
                href="/payments/preview"
                className="admin-squircle-sm border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[12px] font-medium text-amber-200 transition-colors hover:bg-amber-500/20"
              >
                Customer preview
              </Link>
            </AlertAction>
          </Alert>
        )}

        {/* Sticky status & error alerts */}
        {!hasOpenOverlay && (error || notice) && (
          <div className="sticky top-3 z-30">
            {renderStatusAlerts()}
          </div>
        )}

        {/* Bento Grid: Left = Full-height scrollable Payment queue, Right = Receiving accounts (collapsed) + Import statement (full inline) */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.42fr)_minmax(0,1fr)] lg:items-stretch">
          {/* LEFT PANEL: Payment queue (Transactions-page list style, fills height & scrolls inside) */}
          <div className="min-w-0 lg:relative lg:min-h-[calc(100vh-14.5rem)]">
            <section
              className={`${panelClass} flex max-h-[540px] flex-col lg:absolute lg:inset-0 lg:max-h-none`}
            >
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
                <h2
                  className="text-[15px] font-semibold"
                  style={{ color: "#e5e5e5" }}
                >
                  Payment queue
                </h2>

                {/* Transactions-style tab switcher */}
                <div
                  className="admin-squircle-sm flex flex-wrap items-center gap-1 p-0.5"
                  style={{ background: "#0f0f0f", border: "1px solid #1e1e1e" }}
                >
                  {tabs.map((tab) => {
                    const active = filter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setFilter(tab.key)}
                        className="admin-squircle-sm flex cursor-pointer items-center gap-1.5 px-3 py-1 text-[12px] font-medium transition-all duration-100"
                        style={{
                          background: active ? "#1e1e1e" : "transparent",
                          color: active ? "#e5e5e5" : "#666",
                        }}
                      >
                        <span>{tab.label}</span>
                        <Badge
                          variant="secondary"
                          className="h-4 border-transparent px-1.5 text-[10px]"
                          style={{
                            background: active ? "#2d2d2d" : "#181818",
                            color: active ? tab.accent : "#555",
                          }}
                        >
                          {tab.count}
                        </Badge>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-3.5 flex shrink-0 flex-wrap items-center justify-between gap-2.5">
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  <Combobox
                    value={recheckAccountId}
                    onValueChange={setRecheckAccountId}
                    disabled={Boolean(busy)}
                    className="min-w-0 flex-1 sm:w-[260px] sm:flex-none"
                  >
                    <ComboboxTrigger aria-label="Filter queue by account">
                      <ComboboxValue placeholder="All accounts">
                        {selectedRecheckAccount
                          ? `${selectedRecheckAccount.label} · ${selectedRecheckAccount.accountLast4}`
                          : "All accounts"}
                      </ComboboxValue>
                    </ComboboxTrigger>
                    <ComboboxContent>
                      <ComboboxInput placeholder="Search account…" />
                      <ComboboxList>
                        <ComboboxItem
                          value={ALL_ACCOUNTS_OPTION}
                          keywords="all accounts show all"
                          className="border-b border-[#1e1e1e] pb-2 mb-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span>All accounts</span>
                            <span className="font-mono text-[10px] text-[#777]">
                              {orders.length}
                            </span>
                          </div>
                        </ComboboxItem>
                        {accounts.map((account) => (
                          <ComboboxItem
                            key={account.id}
                            value={account.id}
                            keywords={`${account.label} ${account.bankName} ${account.accountLast4}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate">{account.label}</span>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {account.active && (
                                  <Badge
                                    variant="success"
                                    className="h-4 px-1.5 text-[9px]"
                                  >
                                    Active
                                  </Badge>
                                )}
                                <span className="font-mono text-[10px] text-[#777]">
                                  {account.accountLast4}
                                </span>
                              </div>
                            </div>
                          </ComboboxItem>
                        ))}
                        <ComboboxEmpty />
                      </ComboboxList>
                    </ComboboxContent>
                  </Combobox>
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    title={
                      selectedRecheckAccount
                        ? `Re-match pending orders for ${selectedRecheckAccount.label}`
                        : "Re-match pending orders across all accounts"
                    }
                    disabled={Boolean(busy) || accounts.length === 0}
                    onClick={() => {
                      const targetIds = selectedRecheckAccount
                        ? selectedRecheckAccount.id
                        : accounts.map((a) => a.id);
                      void runAction(() => runMatching(targetIds));
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Recheck</span>
                  </button>
                </div>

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
                          ? "Emails sent"
                          : "Email sending not configured",
                        message: result.configured
                          ? `${result.sent} sent · ${result.failed} failed.`
                          : "Configure SMTP credentials to deliver pending confirmation emails.",
                      });
                      await reload();
                    })
                  }
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>Send pending emails</span>
                </button>
              </div>

              {/* Inner scrollable queue table (minimal main info + icon sheet button) */}
              <div
                className="admin-squircle-card mt-4 flex min-h-0 flex-1 flex-col overflow-hidden"
                style={{ border: "1px solid #1e1e1e", background: "#0d0d0d" }}
              >
                {visibleOrders.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center py-16">
                    <p className="text-[13px]" style={{ color: "#555" }}>
                      No orders in this view
                    </p>
                  </div>
                ) : (
                  <div className="min-h-0 flex-1 overflow-auto">
                    <table className="w-full min-w-[540px] text-left text-[13px]">
                      <thead className="sticky top-0 z-10">
                        <tr
                          className="text-[11px] font-medium uppercase tracking-wider"
                          style={{
                            background: "#141414",
                            color: "#555",
                            borderBottom: "1px solid #1e1e1e",
                          }}
                        >
                          <th className="px-4 py-2.5 font-medium">Order</th>
                          <th className="px-4 py-2.5 font-medium">Account</th>
                          <th className="px-4 py-2.5 font-medium">Status</th>
                          <th className="px-4 py-2.5 text-right font-medium">
                            Amount
                          </th>
                          <th className="w-14 px-4 py-2.5 text-right font-medium">
                            Details
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleOrders.map((order) => {
                          const statusBadge = orderStatusBadge(order);
                          return (
                            <tr
                              key={order.token}
                              className="transition-colors duration-75 hover:bg-[#141414]"
                              style={{ borderBottom: "1px solid #1a1a1a" }}
                            >
                              <td className="px-4 py-3">
                                <p
                                  className="text-[13px] font-medium"
                                  style={{ color: "#e5e5e5" }}
                                >
                                  {order.name}
                                </p>
                                <p
                                  className="mt-0.5 font-mono text-[12px]"
                                  style={{ color: "#888" }}
                                >
                                  {order.paymentReference || "Legacy order"}
                                </p>
                              </td>
                              <td
                                className="px-4 py-3 text-[12px]"
                                style={{ color: "#888" }}
                              >
                                {order.paymentAccount?.label ||
                                  "Legacy account"}
                              </td>
                              <td className="px-4 py-3">
                                <Badge variant={statusBadge.variant}>
                                  {statusBadge.label}
                                </Badge>
                              </td>
                              <td
                                className="px-4 py-3 text-right text-[13px] font-medium"
                                style={{
                                  color: order.approved ? "#34d399" : "#e5e5e5",
                                }}
                              >
                                ₹{order.amount}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  aria-label={`Open details for ${order.paymentReference || order.name}`}
                                  title="Open order details"
                                  onClick={() =>
                                    setSelectedOrderToken(order.token)
                                  }
                                  className="admin-squircle-sm inline-flex h-8 w-8 items-center justify-center border border-[#262626] bg-[#1a1a1a] text-[#ccc] transition-colors hover:border-[#333] hover:bg-[#222] hover:text-white"
                                >
                                  <PanelRightOpen className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div
                className="mt-auto flex shrink-0 items-center justify-between pt-3 text-[11px]"
                style={{ color: "#555" }}
              >
                <span>
                  Showing {visibleOrders.length} of {accountOrders.length} order
                  {accountOrders.length === 1 ? "" : "s"}
                  {selectedRecheckAccount
                    ? ` · ${selectedRecheckAccount.label}`
                    : ""}
                </span>
                <span>Newest first</span>
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN: Top = Collapsed Receiving accounts (active only), Bottom = Full Import a bank statement panel */}
          <div className="flex min-w-0 flex-col gap-5">
            {/* TOP RIGHT: Receiving accounts (collapsed — active account only) */}
            <section className={panelClass}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  className="text-[15px] font-semibold"
                  style={{ color: "#e5e5e5" }}
                >
                  Receiving accounts
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    onClick={() => setAccountsSheetOpen(true)}
                  >
                    <Building2 className="h-3.5 w-3.5 text-[#888]" />
                    <span>All accounts</span>
                    <Badge
                      variant="secondary"
                      className="h-4 border-transparent bg-[#242424] px-1.5 text-[10px] text-[#bbb]"
                    >
                      {accounts.length}
                    </Badge>
                  </button>
                  <button
                    type="button"
                    aria-label="Add receiving account"
                    title="Add receiving account"
                    disabled={Boolean(busy)}
                    onClick={() => openAddAccountDialog(false)}
                    className="admin-squircle-sm inline-flex h-[30px] w-[30px] items-center justify-center border border-[#262626] bg-[#1a1a1a] text-[#e5e5e5] transition-colors hover:border-[#333] hover:bg-[#222] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-3.5">
                {activeAccount ? (
                  renderAccountCard(activeAccount, false)
                ) : accounts.length > 0 ? (
                  <div
                    className="admin-squircle-card flex flex-wrap items-center justify-between gap-3 border p-3.5"
                    style={{ background: "#0f0f0f", borderColor: "#222" }}
                  >
                    <div>
                      <p className="text-[13px] font-medium text-[#e5e5e5]">
                        No active receiving account
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#777]">
                        Select an account from the list to accept new payments.
                      </p>
                    </div>
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      onClick={() => setAccountsSheetOpen(true)}
                    >
                      Choose account
                    </button>
                  </div>
                ) : (
                  <div
                    className="admin-squircle-card flex flex-wrap items-center justify-between gap-3 border p-3.5"
                    style={{ background: "#0f0f0f", borderColor: "#222" }}
                  >
                    <div>
                      <p className="text-[13px] font-medium text-[#e5e5e5]">
                        No receiving accounts yet
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#777]">
                        Add a UPI account to generate payment QR codes.
                      </p>
                    </div>
                    <button
                      type="button"
                      className={primaryButtonClass}
                      onClick={() => openAddAccountDialog(false)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add account</span>
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* BOTTOM RIGHT: Full inline Import a bank statement panel */}
            <section className={`${panelClass} flex-1`}>
              <h2
                className="text-[15px] font-semibold"
                style={{ color: "#e5e5e5" }}
              >
                Import a bank statement
              </h2>
              <p className="mt-0.5 text-[12px]" style={{ color: "#666" }}>
                PDF or CSV up to 10 MB · check rows before confirming payments
              </p>

              {renderStatementImporter()}
            </section>
          </div>
        </div>
      </fieldset>

      {/* Sheet: Receiving accounts full list */}
      <Sheet open={accountsSheetOpen} onOpenChange={setAccountsSheetOpen}>
        <SheetContent
          side="right"
          className="admin-squircle-sheet-right flex w-full flex-col gap-0 border-l border-[#1e1e1e] bg-[#141414] p-0 text-[#e5e5e5] sm:max-w-[540px]"
        >
          <SheetHeader
            className="px-5 py-4 pr-12"
            style={{ borderBottom: "1px solid #1e1e1e" }}
          >
            <SheetTitle style={{ color: "#e5e5e5" }}>
              Receiving accounts
            </SheetTitle>
            <SheetDescription style={{ color: "#666" }}>
              {accounts.length} saved account
              {accounts.length === 1 ? "" : "s"} · Existing orders stay linked to
              the account they were paid on
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 space-y-3 overflow-y-auto overflow-x-hidden p-5">
            {renderStatusAlerts()}
            {accounts.length === 0 ? (
              <div
                className="admin-squircle-card border p-5 text-center"
                style={{ background: "#0f0f0f", borderColor: "#222" }}
              >
                <p className="text-[13px] font-medium text-[#e5e5e5]">
                  No receiving accounts saved
                </p>
                <p className="mt-1 text-[12px] text-[#666]">
                  Add a bank account to generate student UPI QR codes.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {accounts.map((account) => renderAccountCard(account, true))}
              </div>
            )}
          </div>

          <SheetFooter
            className="flex-row items-center justify-between gap-2 px-5 py-3.5"
            style={{
              background: "rgba(15, 15, 15, 0.7)",
              borderTop: "1px solid #1e1e1e",
            }}
          >
            <span className="text-[11px]" style={{ color: "#666" }}>
              Only one active account receives new student orders
            </span>
            <button
              type="button"
              className={primaryButtonClass}
              disabled={Boolean(busy)}
              onClick={() => openAddAccountDialog(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add account</span>
            </button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Sheet: Order details (emails, bank ref, Clef/Jev labels, audits) */}
      <Sheet
        open={Boolean(selectedOrder)}
        onOpenChange={(open) => {
          if (!open) setSelectedOrderToken(null);
        }}
      >
        <SheetContent
          side="right"
          className="admin-squircle-sheet-right flex w-full flex-col gap-0 border-l border-[#1e1e1e] bg-[#141414] p-0 text-[#e5e5e5] sm:max-w-[560px]"
        >
          {selectedOrder && (
            <>
              <SheetHeader
                className="px-5 py-4 pr-12"
                style={{ borderBottom: "1px solid #1e1e1e" }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle
                    className="font-mono text-[15px]"
                    style={{ color: "#e5e5e5" }}
                  >
                    {selectedOrder.paymentReference || "Legacy order"}
                  </SheetTitle>
                  <Badge variant={orderStatusBadge(selectedOrder).variant}>
                    {orderStatusBadge(selectedOrder).label}
                  </Badge>
                </div>
                <SheetDescription style={{ color: "#666" }}>
                  {selectedOrder.name} · ₹{selectedOrder.amount}
                </SheetDescription>
              </SheetHeader>

              <div className="flex-1 space-y-4 overflow-y-auto overflow-x-hidden p-5">
                {renderStatusAlerts()}

                {/* Customer & payment summary */}
                <div
                  className="admin-squircle-card space-y-2.5 border p-4 text-[12px]"
                  style={{ background: "#0f0f0f", borderColor: "#222" }}
                >
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#666]">
                    Payment summary
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <p className="text-[11px] text-[#666]">Student name</p>
                      <p className="mt-0.5 font-medium text-[#e5e5e5]">
                        {selectedOrder.name}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#666]">Student email</p>
                      <p className="mt-0.5 break-all text-[#ccc]">
                        {selectedOrder.email}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#666]">
                        Paid to account
                      </p>
                      <p className="mt-0.5 text-[#ccc]">
                        {selectedOrder.paymentAccount?.label ||
                          "Legacy account"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#666]">Amount</p>
                      <p
                        className="mt-0.5 font-medium"
                        style={{
                          color: selectedOrder.approved ? "#34d399" : "#e5e5e5",
                        }}
                      >
                        ₹{selectedOrder.amount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#666]">
                        UTR / Bank reference
                      </p>
                      <p className="mt-0.5 break-all font-mono text-[11px] text-[#ccc]">
                        {selectedOrder.bankReference ||
                          selectedOrder.claimedBankReference ||
                          "Not entered yet"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#666]">Order link ID</p>
                      <p className="mt-0.5 break-all font-mono text-[11px] text-[#777]">
                        {selectedOrder.token}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Review reason & Clef/Jev advisory labels */}
                {(selectedOrder.paymentReviewReason ||
                  (selectedOrder.jevLabels &&
                    selectedOrder.jevLabels.length > 0)) && (
                  <div
                    className="admin-squircle-card space-y-2 border p-4"
                    style={{ background: "#0f0f0f", borderColor: "#222" }}
                  >
                    <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#666]">
                      Review notes &amp; AI suggestions
                    </h3>
                    {selectedOrder.paymentReviewReason && (
                      <Alert variant="warning">
                        <AlertTriangle />
                        <AlertTitle>Needs manual check</AlertTitle>
                        <AlertDescription>
                          {selectedOrder.paymentReviewReason}
                        </AlertDescription>
                      </Alert>
                    )}
                    {selectedOrder.jevLabels?.map((jev, index) => {
                      const labeler = jev.model?.startsWith("cloudflare:")
                        ? "Clef"
                        : "Jev";
                      return (
                        <div
                          key={index}
                          className="admin-squircle-sm flex flex-wrap items-center justify-between gap-2 border border-sky-500/20 bg-sky-500/5 px-3 py-2 text-[12px]"
                          title={`${labeler} suggestion only${jev.model ? ` (${jev.model})` : ""}. It never approves or rejects an order.`}
                        >
                          <div className="flex items-center gap-2 text-sky-200">
                            <Badge variant="info">{labeler}</Badge>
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
                      );
                    })}
                  </div>
                )}

                {/* Email delivery */}
                <div
                  className="admin-squircle-card space-y-2.5 border p-4"
                  style={{ background: "#0f0f0f", borderColor: "#222" }}
                >
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#666]">
                    Email notifications
                  </h3>
                  {selectedOrder.paymentEmails.length === 0 ? (
                    <p className="text-[12px] text-[#666]">
                      No confirmation or update emails sent yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {selectedOrder.paymentEmails.map((email) => (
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
                          {email.status === "FAILED" && (
                            <button
                              type="button"
                              className={secondaryButtonClass}
                              disabled={Boolean(busy)}
                              onClick={() =>
                                void runAction(async () => {
                                  const result = await post(
                                    "/api/breeze-admin/payments",
                                    {
                                      action: "retryEmail",
                                      token: selectedOrder.token,
                                      kind: email.kind,
                                    }
                                  );
                                  setNotice({
                                    variant: result.emailSent
                                      ? "success"
                                      : "warning",
                                    title: result.emailSent
                                      ? "Email sent"
                                      : "Email failed",
                                    message: result.emailSent
                                      ? "Confirmation email delivered."
                                      : result.emailError ||
                                        "Could not send email.",
                                  });
                                  await reload();
                                })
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

                {/* Activity log */}
                <div
                  className="admin-squircle-card space-y-2.5 border p-4"
                  style={{ background: "#0f0f0f", borderColor: "#222" }}
                >
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#666]">
                    Activity log
                  </h3>
                  {selectedOrder.paymentAudits.length === 0 ? (
                    <p className="text-[12px] text-[#666]">
                      No activity logged yet.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-[12px]">
                      {selectedOrder.paymentAudits.map((audit, index) => (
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
              </div>

              <SheetFooter
                className="flex-row flex-wrap items-center justify-between gap-2 px-5 py-3.5"
                style={{
                  background: "rgba(15, 15, 15, 0.7)",
                  borderTop: "1px solid #1e1e1e",
                }}
              >
                <Link
                  className={secondaryButtonClass}
                  title="Open the payment & QR status page the student sees"
                  href={
                    previewOnly
                      ? "/payments/preview"
                      : `/checkout?token=${selectedOrder.token}`
                  }
                >
                  Student payment page
                </Link>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedOrder.approved && !previewOnly && (
                    <Link
                      className={primaryButtonClass}
                      href={`/reciept/${selectedOrder.token}`}
                    >
                      View receipt
                    </Link>
                  )}
                  {!selectedOrder.approved &&
                    !selectedOrder.rejected &&
                    !previewOnly && (
                      <Link
                        className={secondaryButtonClass}
                        href="/admin/breeze-admin?tab=pending"
                      >
                        Review payment proof
                      </Link>
                    )}
                </div>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Dialog: Add receiving account */}
      <Dialog
        open={addAccountOpen}
        onOpenChange={(open) => {
          if (!open) closeAddAccountDialog();
        }}
      >
        <DialogContent
          className="gap-0 p-0 sm:max-w-[480px]"
          style={{
            background: "#141414",
            border: "1px solid #1e1e1e",
            color: "#e5e5e5",
          }}
        >
          <DialogHeader
            className="px-5 py-4 pr-12"
            style={{ borderBottom: "1px solid #1e1e1e" }}
          >
            <DialogTitle
              className="text-[15px] font-semibold"
              style={{ color: "#e5e5e5" }}
            >
              Add receiving account
            </DialogTitle>
            <DialogDescription
              className="mt-0.5 text-[12px]"
              style={{ color: "#666" }}
            >
              Saved accounts start paused until you set one as active.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={addAccount}>
            <div className="space-y-4 p-5">
              {accountFormError && (
                <Alert variant="destructive">
                  <AlertCircle />
                  <AlertTitle>Could not save account</AlertTitle>
                  <AlertDescription>{accountFormError}</AlertDescription>
                </Alert>
              )}

              <div className="grid gap-3.5 sm:grid-cols-2">
                {[
                  ["label", "Account nickname", "Festival collection A"],
                  ["bankName", "Bank name", "Receiving bank"],
                  ["accountLast4", "Last 4 digits", "1234"],
                  ["upiId", "UPI ID", "recipient@bank"],
                  [
                    "payeeName",
                    "Account holder name (as shown on UPI)",
                    "Account holder name",
                  ],
                ].map(([name, label, placeholder]) => (
                  <label
                    key={name}
                    className={`space-y-1.5 text-[12px] text-[#aaa] ${
                      name === "payeeName" ? "sm:col-span-2" : ""
                    }`}
                  >
                    <span className="block font-medium text-[#ccc]">
                      {label}
                    </span>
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
              </div>
            </div>

            <DialogFooter
              className="gap-2 px-5 py-3.5"
              style={{
                background: "rgba(15, 15, 15, 0.7)",
                borderTop: "1px solid #1e1e1e",
              }}
            >
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={busy === "account"}
                onClick={closeAddAccountDialog}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={primaryButtonClass}
                disabled={Boolean(busy)}
              >
                {busy === "account" ? "Saving…" : "Save account"}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm note-matching dialog */}
      <AlertDialog
        open={Boolean(verifyNotesTarget)}
        onOpenChange={(open) => {
          if (!open && verifyNotesTarget) closeVerifyNotesDialog();
        }}
      >
        <AlertDialogContent
          className="admin-squircle-panel max-w-[440px] gap-0 p-0"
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
              Allow automatic note matching?
            </AlertDialogTitle>
            <AlertDialogDescription
              className="mt-1 text-[12px] leading-relaxed"
              style={{ color: "#888" }}
            >
              Before turning this on, check a real UPI payment on{" "}
              <strong style={{ color: "#e5e5e5" }}>
                {verifyNotesTarget?.label}
              </strong>
              &apos;s bank statement from PhonePe, GPay, Paytm, and BHIM. Only
              enable this if the full Breeze order code (BZ27…) appears in the
              statement description. Otherwise keep it off so orders match by
              UTR number.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter
            className="gap-2 px-5 py-3"
            style={{ borderTop: "1px solid #1e1e1e" }}
          >
            <AlertDialogCancel
              className="admin-squircle-sm h-8 cursor-pointer text-[13px] font-medium"
              style={{
                background: "transparent",
                border: "1px solid #262626",
                color: "#888",
              }}
              onClick={closeVerifyNotesDialog}
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="admin-squircle-sm h-8 cursor-pointer text-[13px] font-medium"
              style={{ background: "#e5e5e5", color: "#0a0a0a" }}
              onClick={() => {
                const target = verifyNotesTarget;
                closeVerifyNotesDialog();
                if (target) void accountAction(target, "verifyNotes");
              }}
            >
              Enable auto note matching
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
