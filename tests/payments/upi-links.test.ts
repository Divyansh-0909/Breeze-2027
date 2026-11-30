import { test } from "node:test";
import assert from "node:assert/strict";
import { upiPaymentUrl } from "../../lib/payments/core";
import {
  detectUpiPlatform,
  parseUpiPaymentDetails,
  upiAppPaymentLinks,
  withoutPrefilledAmount,
} from "../../lib/payments/upi-links";

const reference = "BZ27ABCDEFGHJK";
const serverPaymentUrl = upiPaymentUrl({
  upiId: "recipient@bank",
  payeeName: "Test Payee",
  amount: "5",
  reference,
});

function extractQueryParams(link: string): URLSearchParams {
  const queryIndex = link.indexOf("?");
  assert.ok(queryIndex !== -1, `Expected query string in ${link}`);
  const endIndex = link.indexOf("#", queryIndex);
  const query = endIndex === -1 ? link.slice(queryIndex + 1) : link.slice(queryIndex + 1, endIndex);
  return new URLSearchParams(query);
}

test("direct UPI app links preserve recipient, amount, currency, and note without tr or + spaces", () => {
  const qrParams = new URL(serverPaymentUrl).searchParams;
  const android = upiAppPaymentLinks(serverPaymentUrl, "android", "https://example.invalid/checkout?token=abc#qr-fallback");
  assert.deepEqual(android.map(app => app.label), ["PhonePe", "Google Pay", "Paytm", "BHIM"]);
  assert.deepEqual(
    android.map(app => app.href.match(/package=([^;]+);/)?.[1]),
    ["com.phonepe.app", "com.google.android.apps.nbu.paisa.user", "net.one97.paytm", "in.org.npci.upiapp"],
  );
  for (const app of android) {
    assert.ok(app.href.startsWith("intent://pay?"));
    assert.ok(app.href.includes("#Intent;scheme=upi;"));
    assert.equal(app.href.includes("+"), false);
    const params = extractQueryParams(app.href);
    assert.equal(params.get("pa"), qrParams.get("pa"));
    assert.equal(params.get("pn"), qrParams.get("pn"));
    assert.equal(params.get("am"), "5.00");
    assert.equal(params.get("cu"), "INR");
    assert.equal(params.get("tn"), `BREEZE ${reference}`);
    assert.equal(params.has("tr"), false);
  }

  const ios = upiAppPaymentLinks(serverPaymentUrl, "ios");
  assert.deepEqual(ios.map(app => app.label), ["PhonePe", "Google Pay", "Paytm via QR", "BHIM"]);
  assert.ok(ios[0].href.startsWith("phonepe://pay?"));
  assert.ok(ios[1].href.startsWith("gpay://upi/pay?"));
  assert.equal(ios[2].href, "#qr-fallback");
  assert.ok(ios[3].href.startsWith("bhim://upi/pay?"));
  for (const app of ios.filter(entry => entry.id !== "paytm")) {
    assert.equal(app.href.includes("+"), false);
    const params = extractQueryParams(app.href);
    assert.equal(params.get("pa"), qrParams.get("pa"));
    assert.equal(params.get("pn"), qrParams.get("pn"));
    assert.equal(params.get("am"), "5.00");
    assert.equal(params.get("cu"), "INR");
    assert.equal(params.get("tn"), `BREEZE ${reference}`);
    assert.equal(params.has("tr"), false);
  }
});

test("withoutPrefilledAmount removes am/tr for open-amount QR fallback while keeping BZ27 note", () => {
  const openUrl = withoutPrefilledAmount(serverPaymentUrl);
  assert.equal(openUrl.includes("+"), false);
  const parsed = new URL(openUrl);
  assert.equal(parsed.protocol, "upi:");
  assert.equal(parsed.searchParams.get("pa"), "recipient@bank");
  assert.equal(parsed.searchParams.get("pn"), "Test Payee");
  assert.equal(parsed.searchParams.get("cu"), "INR");
  assert.equal(parsed.searchParams.get("tn"), `BREEZE ${reference}`);
  assert.equal(parsed.searchParams.has("am"), false);
  assert.equal(parsed.searchParams.has("tr"), false);

  assert.deepEqual(parseUpiPaymentDetails(serverPaymentUrl), {
    upiId: "recipient@bank",
    payeeName: "Test Payee",
    amount: "5.00",
    note: `BREEZE ${reference}`,
  });
});

test("detectUpiPlatform separates Android, iOS, and desktop/touch-laptop browsers", () => {
  assert.equal(detectUpiPlatform("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36"), "android");
  assert.equal(detectUpiPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), "ios");
  assert.equal(detectUpiPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5), "ios");
  assert.equal(detectUpiPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10), "other");
  assert.deepEqual(upiAppPaymentLinks(serverPaymentUrl, "other"), []);
});
