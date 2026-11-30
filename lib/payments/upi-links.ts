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

function normalizedFallbackUrl(fallbackUrl?: string): string | null {
  if (!fallbackUrl) return null;
  try {
    const parsed = new URL(fallbackUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function upiAppPaymentLinks(paymentUrl: string, platform: UpiPlatform, fallbackUrl?: string) {
  if (platform === "other") return [];

  const parsed = new URL(paymentUrl);
  if (parsed.protocol !== "upi:") {
    throw new Error("Expected a upi:// payment link.");
  }
  const query = [...parsed.searchParams.entries()]
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  const safeFallback = platform === "android" ? normalizedFallbackUrl(fallbackUrl) : null;

  const fallbackExtra = safeFallback ? `S.browser_fallback_url=${encodeURIComponent(safeFallback)};` : "";

  return UPI_APP_OPTIONS.map(app => {
    // The Paytm iOS app declined the direct handoff for this checkout, while scanning the QR worked.
    if (platform === "ios" && !app.iosBase) {
      return { id: app.id, label: `${app.label} via QR`, href: "#qr-fallback" };
    }

    return {
      id: app.id,
      label: app.label,
      href: platform === "android"
        ? `intent://pay?${query}#Intent;scheme=upi;package=${app.androidPackage};${fallbackExtra}end;`
        : `${app.iosBase}?${query}`,
    };
  });
}
