export type UpiPlatform = "android" | "ios" | "other";

export type UpiAppOption = {
  id: "phonepe" | "gpay" | "paytm" | "bhim";
  label: string;
  androidPackage: string;
  iosBase: string | null;
};

export const UPI_APP_OPTIONS: readonly UpiAppOption[] = [
  { id: "phonepe", label: "PhonePe", androidPackage: "com.phonepe.app", iosBase: "phonepe://pay" },
  { id: "gpay", label: "Google Pay", androidPackage: "com.google.android.apps.nbu.paisa.user", iosBase: "gpay://upi/pay" },
  { id: "paytm", label: "Paytm", androidPackage: "net.one97.paytm", iosBase: null },
  { id: "bhim", label: "BHIM", androidPackage: "in.org.npci.upiapp", iosBase: "bhim://upi/pay" },
];

export function detectUpiPlatform(userAgent: string, maxTouchPoints = 0): UpiPlatform {
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && maxTouchPoints > 1)) {
    return "ios";
  }
  return "other";
}

function encodeUpiEntries(entries: [string, string][]): string {
  return entries.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&");
}

function parseUpiUrl(paymentUrl: string): URL {
  const parsed = new URL(paymentUrl);
  if (parsed.protocol !== "upi:") {
    throw new Error("Expected a upi:// payment link.");
  }
  return parsed;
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

/**
 * Strips prefilled amount and transaction reference (`am`, `tr`) for an open-amount fallback QR
 * while keeping payee (`pa`, `pn`), currency (`cu`), and the `BREEZE BZ27...` order note (`tn`).
 */
export function withoutPrefilledAmount(paymentUrl: string): string {
  const parsed = parseUpiUrl(paymentUrl);
  const filtered = [...parsed.searchParams.entries()].filter(([key]) => key !== "am" && key !== "tr");
  return `upi://pay?${encodeUpiEntries(filtered)}`;
}

/**
 * Extracts payee, amount, and order note from a `upi://pay` link for manual "Pay to UPI ID" fallback.
 */
export function parseUpiPaymentDetails(paymentUrl: string): {
  upiId: string;
  payeeName: string;
  amount: string;
  note: string;
} {
  const parsed = parseUpiUrl(paymentUrl);
  return {
    upiId: parsed.searchParams.get("pa") || "",
    payeeName: parsed.searchParams.get("pn") || "",
    amount: parsed.searchParams.get("am") || "",
    note: parsed.searchParams.get("tn") || "",
  };
}

/**
 * Builds per-app UPI payment buttons for Android (Chrome intents) and iOS (app URL schemes, routing
 * Paytm iOS to `#qr-fallback` so users avoid iOS deep-link UPI risk-policy declines).
 */
export function upiAppPaymentLinks(paymentUrl: string, platform: UpiPlatform, fallbackUrl?: string) {
  if (platform === "other") return [];

  const parsed = parseUpiUrl(paymentUrl);
  const query = encodeUpiEntries([...parsed.searchParams.entries()]);
  const safeFallback = platform === "android" ? normalizedFallbackUrl(fallbackUrl) : null;
  const fallbackExtra = safeFallback ? `S.browser_fallback_url=${encodeURIComponent(safeFallback)};` : "";

  return UPI_APP_OPTIONS.map(app => {
    if (platform === "ios" && !app.iosBase) {
      return { id: app.id, label: `${app.label} via QR`, href: "#qr-fallback" };
    }

    return {
      id: app.id,
      label: app.label,
      href:
        platform === "android"
          ? `intent://pay?${query}#Intent;scheme=upi;package=${app.androidPackage};${fallbackExtra}end;`
          : `${app.iosBase}?${query}`,
    };
  });
}
