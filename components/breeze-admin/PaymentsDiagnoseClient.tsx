"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import {
  buildUpiAppDeepLinks,
  buildUpiDiagnosticVariants,
  detectDiagnosticPlatform,
  type DiagnosticPlatform,
} from "@/lib/payments/upi-diagnostics";

export type DiagnosticOrder = {
  token: string;
  name: string;
  amount: string;
  paymentReference: string;
  paymentStatus: string;
  paymentUpiId: string;
  paymentPayeeName: string;
  createdAt: string;
};

type Props = {
  accountLabel: string | null;
  noteMatchingVerified: boolean;
  initialOrders: DiagnosticOrder[];
  initialToken?: string;
};

export default function PaymentsDiagnoseClient({
  accountLabel,
  noteMatchingVerified,
  initialOrders,
  initialToken,
}: Props) {
  const [orders, setOrders] = useState<DiagnosticOrder[]>(initialOrders);
  const [selectedToken, setSelectedToken] = useState<string>(() => {
    if (initialToken && initialOrders.some(o => o.token === initialToken)) return initialToken;
    return initialOrders[0]?.token || "";
  });
  const [platform, setPlatform] = useState<DiagnosticPlatform>("ios");
  const [fallbackBase, setFallbackBase] = useState<string | undefined>(undefined);
  const [qrImages, setQrImages] = useState<Record<string, string>>({});
  const [copiedField, setCopiedField] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [overrideUpi, setOverrideUpi] = useState("");
  const [overridePayee, setOverridePayee] = useState("");

  useEffect(() => {
    setPlatform(detectDiagnosticPlatform(navigator.userAgent, navigator.maxTouchPoints));
    setFallbackBase(`${window.location.origin}${window.location.pathname}`);
  }, []);

  const selectedOrder = orders.find(order => order.token === selectedToken) || null;
  const activeUpiId = overrideUpi.trim() || selectedOrder?.paymentUpiId || "";
  const activePayeeName = overridePayee.trim() || selectedOrder?.paymentPayeeName || "";

  const diagnostic = useMemo(() => {
    if (!selectedOrder || !activeUpiId || !activePayeeName) return null;
    try {
      return buildUpiDiagnosticVariants({
        upiId: activeUpiId,
        payeeName: activePayeeName,
        amount: selectedOrder.amount,
        reference: selectedOrder.paymentReference,
      });
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Invalid UPI parameters." };
    }
  }, [selectedOrder, activeUpiId, activePayeeName]);

  useEffect(() => {
    if (!diagnostic || "error" in diagnostic) {
      setQrImages({});
      return;
    }
    let alive = true;
    Promise.all(
      diagnostic.variants.map(async variant => {
        const dataUrl = await QRCode.toDataURL(variant.url, { width: 240, margin: 2, errorCorrectionLevel: "M" });
        return [variant.id, dataUrl] as const;
      }),
    )
      .then(entries => {
        if (alive) setQrImages(Object.fromEntries(entries));
      })
      .catch(() => {
        if (alive) setQrImages({});
      });
    return () => {
      alive = false;
    };
  }, [diagnostic]);

  async function createDiagnosticOrder() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/breeze-admin/payments/diagnose", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create diagnostic order.");
      setOrders(prev => [data.order, ...prev]);
      setSelectedToken(data.order.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create diagnostic order.");
    } finally {
      setBusy(false);
    }
  }

  async function copyText(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      setTimeout(() => setCopiedField(""), 2000);
    } catch {
      setError("Clipboard copy failed; select and copy the value manually.");
    }
  }

  return (
    <div className="space-y-6 text-[#202020]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-purple-700">Breeze 2027 · Admin UPI Diagnostics</p>
          <h1 className="mt-1 text-2xl font-semibold">UPI Link &amp; QR Variant Matrix (V1–V6)</h1>
          <p className="mt-1 text-sm text-gray-600">
            Admin-only test harness. Every variant preserves <code className="rounded bg-gray-100 px-1">tn=BREEZE &lt;BZ27...&gt;</code> for statement matching and omits unverified merchant tags.
          </p>
        </div>
        <Link href="/admin/breeze-admin/payments" className="rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50">
          Back to payments
        </Link>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-64 flex-1">
            <label className="block text-sm font-medium">
              Test order
              <select
                className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
                value={selectedToken}
                onChange={event => setSelectedToken(event.target.value)}
              >
                {!orders.length && <option value="">No unpaid orders — create one first</option>}
                {orders.map(order => (
                  <option key={order.token} value={order.token}>
                    {order.paymentReference} · ₹{order.amount} · {order.name} ({order.paymentStatus})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            type="button"
            onClick={() => void createDiagnosticOrder()}
            disabled={busy}
            className="rounded-lg bg-[#202020] px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            {busy ? "Creating…" : "New ₹5 diagnostic order"}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-xs text-gray-600">
          <span>
            Account: <strong>{accountLabel || "None active"}</strong> · Note matching verified:{" "}
            <strong>{noteMatchingVerified ? "Yes" : "No"}</strong>
          </span>
          <div className="flex items-center gap-2">
            <span>V5 deep-link target OS:</span>
            {(["ios", "android"] as const).map(os => (
              <button
                key={os}
                type="button"
                onClick={() => setPlatform(os)}
                className={`rounded-md border px-2.5 py-1 font-medium ${
                  platform === os ? "border-purple-700 bg-purple-700 text-white" : "border-gray-300 bg-white text-gray-700"
                }`}
              >
                {os === "ios" ? "iPhone (iOS)" : "Android (Chrome)"}
              </button>
            ))}
          </div>
        </div>

        <details className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs">
          <summary className="cursor-pointer font-medium text-gray-700">
            Control 7(c): temporary client-only UPI ID override (not saved to DB)
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block">
              Alternate Payee UPI ID
              <input
                className="mt-1 w-full rounded border border-gray-300 bg-white px-2.5 py-1.5 text-sm"
                placeholder="adult-test@bank (optional)"
                value={overrideUpi}
                onChange={e => setOverrideUpi(e.target.value)}
              />
            </label>
            <label className="block">
              Alternate Payee Name
              <input
                className="mt-1 w-full rounded border border-gray-300 bg-white px-2.5 py-1.5 text-sm"
                placeholder="Payee display name (optional)"
                value={overridePayee}
                onChange={e => setOverridePayee(e.target.value)}
              />
            </label>
          </div>
        </details>
      </section>

      {diagnostic && "error" in diagnostic && (
        <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {diagnostic.error}
        </p>
      )}

      {selectedOrder && diagnostic && !("error" in diagnostic) && (
        <>
          <div className="grid gap-5 md:grid-cols-2">
            {diagnostic.variants.map(variant => {
              const appLinks = buildUpiAppDeepLinks(
                variant.url,
                platform,
                fallbackBase ? `${fallbackBase}?token=${selectedOrder.token}#variant-${variant.id}` : undefined,
              );
              return (
                <section
                  key={variant.id}
                  id={`variant-${variant.id}`}
                  className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4"
                >
                  <div>
                    <h2 className="text-lg font-semibold">{variant.title}</h2>
                    <p className="text-xs text-gray-500">Params: {variant.subtitle}</p>
                  </div>

                  {qrImages[variant.id] && (
                    <Image
                      src={qrImages[variant.id]}
                      alt={`${variant.id} QR`}
                      width={240}
                      height={240}
                      unoptimized
                      className="mx-auto rounded-lg border border-gray-200 bg-white"
                    />
                  )}

                  <a
                    href={variant.url}
                    className="block rounded-lg bg-[#202020] px-4 py-2.5 text-center text-sm font-medium text-white"
                  >
                    Open generic link ({variant.id} · upi://pay)
                  </a>

                  <div className="border-t pt-3">
                    <p className="mb-2 text-xs font-medium text-gray-600">
                      V5 · {variant.id} app-specific links ({platform === "ios" ? "iPhone schemes" : "Android Chrome intents"}):
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {appLinks.map(app => (
                        <a
                          key={app.id}
                          href={app.href}
                          className="rounded-lg border border-purple-700 px-2 py-2 text-center text-xs font-medium text-purple-800 hover:bg-purple-50"
                        >
                          {app.label}
                        </a>
                      ))}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>

          <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
            <div>
              <h2 className="text-lg font-semibold">V6 · Manual Pay (Copy UPI ID, Amount &amp; Note)</h2>
              <p className="mt-1 text-sm text-gray-600">
                Open your UPI app manually, choose <strong>Pay to UPI ID</strong>, enter ₹{diagnostic.manual.amount}, and{" "}
                <strong>type or paste the exact note below</strong> so statement matching finds this order.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ["UPI ID", diagnostic.manual.upiId],
                ["Amount (INR)", diagnostic.manual.amount],
                ["Order Note (exact)", diagnostic.manual.note],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-gray-200 p-3">
                  <p className="text-xs text-gray-500">{label}</p>
                  <p className="mt-1 break-all font-mono text-sm font-medium">{value}</p>
                  <button
                    type="button"
                    onClick={() => void copyText(label, value)}
                    className="mt-2 rounded border border-gray-300 px-2.5 py-1 text-xs font-medium hover:bg-gray-50"
                  >
                    {copiedField === label ? "Copied!" : `Copy ${label.split(" ")[0]}`}
                  </button>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
