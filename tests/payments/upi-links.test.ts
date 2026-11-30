import { test } from "node:test";
import assert from "node:assert/strict";
import { upiPaymentUrl } from "../../lib/payments/core";
import { detectUpiPlatform, upiAppPaymentLinks } from "../../lib/payments/upi-links";

const reference = "BZ275Y3L8VUNES";
const serverPaymentUrl = upiPaymentUrl({
  upiId: "testpayee@examplebank",
  payeeName: "Test Payee Name",
  amount: "5",
  reference,
});

function extractQueryParams(link: string): URLSearchParams {
  const withoutFragment = link.split("#")[0];
  const queryIndex = withoutFragment.indexOf("?");
  assert.notEqual(queryIndex, -1, `Expected query params in ${link}`);
  return new URLSearchParams(withoutFragment.slice(queryIndex + 1));
}

test("direct UPI app links preserve the exact recipient, amount, currency, order ID, and note", () => {
  const qrParams = new URL(serverPaymentUrl).searchParams;

  const android = upiAppPaymentLinks(serverPaymentUrl, "android", "https://example.invalid/checkout?token=abc#qr-fallback");
  assert.deepEqual(android.map(a => a.label), ["PhonePe", "Google Pay", "Paytm", "BHIM"]);
  assert.ok(android[0].href.startsWith("intent://pay?"));
  assert.ok(android[0].href.includes("#Intent;scheme=upi;package=com.phonepe.app;"));
  assert.ok(android[1].href.includes("#Intent;scheme=upi;package=com.google.android.apps.nbu.paisa.user;"));
  assert.ok(android[2].href.includes("#Intent;scheme=upi;package=net.one97.paytm;"));
  assert.ok(android[3].href.includes("#Intent;scheme=upi;package=in.org.npci.upiapp;"));
  for (const app of android) {
    assert.ok(app.href.includes("S.browser_fallback_url=https%3A%2F%2Fexample.invalid%2Fcheckout%3Ftoken%3Dabc%23qr-fallback;end;"));
    const params = extractQueryParams(app.href);
    assert.equal(params.get("pa"), qrParams.get("pa"));
    assert.equal(params.get("pn"), qrParams.get("pn"));
    assert.equal(params.get("am"), "5.00");
    assert.equal(params.get("cu"), "INR");
    assert.equal(params.get("tn"), `BREEZE ${reference}`);
    assert.equal(params.get("tr"), reference);
  }

  const ios = upiAppPaymentLinks(serverPaymentUrl, "ios");
  assert.deepEqual(ios.map(a => a.label), ["PhonePe", "Google Pay", "Paytm via QR", "BHIM"]);
  assert.ok(ios[0].href.startsWith("phonepe://pay?"));
  assert.ok(ios[1].href.startsWith("gpay://upi/pay?"));
  assert.ok(ios[3].href.startsWith("bhim://upi/pay?"));
  for (const app of ios.filter(app => app.id !== "paytm")) {
    const params = extractQueryParams(app.href);
    assert.equal(params.get("pa"), qrParams.get("pa"));
    assert.equal(params.get("pn"), qrParams.get("pn"));
    assert.equal(params.get("am"), "5.00");
    assert.equal(params.get("cu"), "INR");
    assert.equal(params.get("tn"), `BREEZE ${reference}`);
    assert.equal(params.get("tr"), reference);
  }
});

test("Paytm uses the checkout QR on iOS and the app intent on Android", () => {
  const iosPaytm = upiAppPaymentLinks(serverPaymentUrl, "ios").find(app => app.id === "paytm");
  const androidPaytm = upiAppPaymentLinks(serverPaymentUrl, "android").find(app => app.id === "paytm");
  assert.equal(iosPaytm?.href, "#qr-fallback");
  assert.ok(androidPaytm?.href.includes("package=net.one97.paytm;"));
});

test("desktop and laptop browsers get no UPI app links, including touch-enabled laptops", () => {
  for (const [userAgent, maxTouchPoints] of [
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0],
    ["Mozilla/5.0 (X11; CrOS x86_64 16093.68.0)", 10],
  ] as const) {
    const platform = detectUpiPlatform(userAgent, maxTouchPoints);
    assert.equal(platform, "other");
    assert.deepEqual(upiAppPaymentLinks(serverPaymentUrl, platform), []);
  }
});

test("detectUpiPlatform distinguishes Android, iPhone/iPad, and desktop browsers", () => {
  assert.equal(detectUpiPlatform("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36"), "android");
  assert.equal(detectUpiPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"), "ios");
  assert.equal(detectUpiPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5), "ios");
  assert.equal(detectUpiPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0), "other");
});
