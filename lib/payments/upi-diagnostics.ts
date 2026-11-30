export type DiagnosticVariantId = "V1" | "V2" | "V3" | "V4";
export type DiagnosticPlatform = "ios" | "android";

export type UpiDiagnosticVariant = {
  id: DiagnosticVariantId;
  title: string;
  subtitle: string;
  includedParams: string[];
  url: string;
};

export type DiagnosticAppOption = {
  id: "gpay" | "phonepe" | "paytm";
  label: string;
  androidPackage: string;
  iosBase: string;
};

export const DIAGNOSTIC_APPS: readonly DiagnosticAppOption[] = [
  { id: "gpay", label: "Google Pay", androidPackage: "com.google.android.apps.nbu.paisa.user", iosBase: "gpay://upi/pay" },
  { id: "phonepe", label: "PhonePe", androidPackage: "com.phonepe.app", iosBase: "phonepe://pay" },
  { id: "paytm", label: "Paytm", androidPackage: "net.one97.paytm", iosBase: "paytmmp://pay" },
];

export function detectDiagnosticPlatform(userAgent: string, maxTouchPoints = 0): DiagnosticPlatform {
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && maxTouchPoints > 1)) {
    return "ios";
  }
  return "ios";
}

function formatAmount(amount: string): string {
  const trimmed = amount.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    throw new Error("Invalid amount.");
  }
  const [whole, frac = ""] = trimmed.split(".");
  return `${BigInt(whole).toString()}.${frac.padEnd(2, "0")}`;
}

function encodeQuery(entries: [string, string][]): string {
  return entries.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&");
}

function normalizedFallbackUrl(fallbackUrl?: string): string | null {
  if (!fallbackUrl) return null;
  try {
    const parsed = new URL(fallbackUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function buildUpiDiagnosticVariants(input: {
  upiId: string;
  payeeName: string;
  amount: string;
  reference: string;
}): { variants: UpiDiagnosticVariant[]; manual: { upiId: string; amount: string; note: string } } {
  const upiId = input.upiId.trim();
  const payeeName = input.payeeName.trim();
  const reference = input.reference.trim().toUpperCase();
  if (!/^[\w.+-]{2,256}@[a-zA-Z][\w.-]{1,63}$/.test(upiId)) throw new Error("Invalid receiving UPI ID.");
  if (!payeeName) throw new Error("Invalid payee name.");
  if (!/^BZ27[A-HJ-NP-Z2-9]{10}$/.test(reference)) throw new Error("Invalid payment reference.");

  const amount = formatAmount(input.amount);
  const note = `BREEZE ${reference}`;

  const specs: {
    id: DiagnosticVariantId;
    title: string;
    subtitle: string;
    params: [string, string][];
  }[] = [
    {
      id: "V1",
      title: "V1 · Current format",
      subtitle: "pa, pn, am, cu, tn, tr",
      params: [
        ["pa", upiId],
        ["pn", payeeName],
        ["am", amount],
        ["cu", "INR"],
        ["tn", note],
        ["tr", reference],
      ],
    },
    {
      id: "V2",
      title: "V2 · Without tr",
      subtitle: "pa, pn, am, cu, tn",
      params: [
        ["pa", upiId],
        ["pn", payeeName],
        ["am", amount],
        ["cu", "INR"],
        ["tn", note],
      ],
    },
    {
      id: "V3",
      title: "V3 · Without am (type amount)",
      subtitle: "pa, pn, cu, tn, tr",
      params: [
        ["pa", upiId],
        ["pn", payeeName],
        ["cu", "INR"],
        ["tn", note],
        ["tr", reference],
      ],
    },
    {
      id: "V4",
      title: "V4 · Minimal (no am, no tr)",
      subtitle: "pa, pn, cu, tn",
      params: [
        ["pa", upiId],
        ["pn", payeeName],
        ["cu", "INR"],
        ["tn", note],
      ],
    },
  ];

  const variants = specs.map(spec => ({
    id: spec.id,
    title: spec.title,
    subtitle: spec.subtitle,
    includedParams: spec.params.map(([key]) => key),
    url: `upi://pay?${encodeQuery(spec.params)}`,
  }));

  return {
    variants,
    manual: { upiId, amount, note },
  };
}

export function buildUpiAppDeepLinks(variantUrl: string, platform: DiagnosticPlatform, fallbackUrl?: string) {
  const parsed = new URL(variantUrl);
  if (parsed.protocol !== "upi:") {
    throw new Error("Expected a upi:// payment link.");
  }
  const query = encodeQuery([...parsed.searchParams.entries()]);
  const safeFallback = platform === "android" ? normalizedFallbackUrl(fallbackUrl) : null;
  const fallbackExtra = safeFallback ? `S.browser_fallback_url=${encodeURIComponent(safeFallback)};` : "";

  return DIAGNOSTIC_APPS.map(app => ({
    id: app.id,
    label: app.label,
    href:
      platform === "android"
        ? `intent://pay?${query}#Intent;scheme=upi;package=${app.androidPackage};${fallbackExtra}end;`
        : `${app.iosBase}?${query}`,
  }));
}
