import { test } from "node:test";
import assert from "node:assert/strict";
import { buildUpiAppDeepLinks, buildUpiDiagnosticVariants, detectDiagnosticPlatform } from "../../lib/payments/upi-diagnostics";

const reference = "BZ275Y3L8VUNES";

function queryParams(url: string) {
  const clean = url.split("#")[0];
  const idx = clean.indexOf("?");
  assert.notEqual(idx, -1);
  return new URLSearchParams(clean.slice(idx + 1));
}

test("buildUpiDiagnosticVariants generates V1-V4 with expected params and BZ27 code in tn", () => {
  const { variants, manual } = buildUpiDiagnosticVariants({
    upiId: "testacct@examplebank",
    payeeName: "Test Payee Name",
    amount: "5",
    reference,
  });

  assert.deepEqual(variants.map(v => v.id), ["V1", "V2", "V3", "V4"]);
  const byId = Object.fromEntries(variants.map(v => [v.id, v]));

  assert.deepEqual(byId.V1.includedParams, ["pa", "pn", "am", "cu", "tn", "tr"]);
  assert.deepEqual(byId.V2.includedParams, ["pa", "pn", "am", "cu", "tn"]);
  assert.deepEqual(byId.V3.includedParams, ["pa", "pn", "cu", "tn", "tr"]);
  assert.deepEqual(byId.V4.includedParams, ["pa", "pn", "cu", "tn"]);

  for (const variant of variants) {
    const p = queryParams(variant.url);
    assert.equal(p.get("pa"), "testacct@examplebank");
    assert.equal(p.get("pn"), "Test Payee Name");
    assert.equal(p.get("cu"), "INR");
    assert.equal(p.get("tn"), `BREEZE ${reference}`);
    assert.equal(p.has("mc"), false);
    assert.equal(p.has("mode"), false);
    assert.equal(p.has("purpose"), false);
  }

  assert.equal(queryParams(byId.V1.url).get("am"), "5.00");
  assert.equal(queryParams(byId.V1.url).get("tr"), reference);
  assert.equal(queryParams(byId.V2.url).get("am"), "5.00");
  assert.equal(queryParams(byId.V2.url).has("tr"), false);
  assert.equal(queryParams(byId.V3.url).has("am"), false);
  assert.equal(queryParams(byId.V3.url).get("tr"), reference);
  assert.equal(queryParams(byId.V4.url).has("am"), false);
  assert.equal(queryParams(byId.V4.url).has("tr"), false);

  assert.deepEqual(manual, { upiId: "testacct@examplebank", amount: "5.00", note: `BREEZE ${reference}` });
});

test("buildUpiAppDeepLinks wraps each variant cleanly for iOS and Android without altering variant params", () => {
  const { variants } = buildUpiDiagnosticVariants({
    upiId: "testacct@examplebank",
    payeeName: "Test Payee Name",
    amount: "5",
    reference,
  });

  for (const variant of variants) {
    const baseParams = queryParams(variant.url);
    const iosLinks = buildUpiAppDeepLinks(variant.url, "ios");
    assert.deepEqual(iosLinks.map(l => l.label), ["Google Pay", "PhonePe", "Paytm"]);
    assert.ok(iosLinks[0].href.startsWith("gpay://upi/pay?"));
    assert.ok(iosLinks[1].href.startsWith("phonepe://pay?"));
    assert.ok(iosLinks[2].href.startsWith("paytmmp://pay?"));
    for (const link of iosLinks) {
      assert.equal(queryParams(link.href).toString(), baseParams.toString());
    }

    const androidLinks = buildUpiAppDeepLinks(variant.url, "android", "https://example.invalid/admin/breeze-admin/payments/diagnose");
    assert.ok(androidLinks[0].href.includes("package=com.google.android.apps.nbu.paisa.user;"));
    assert.ok(androidLinks[1].href.includes("package=com.phonepe.app;"));
    assert.ok(androidLinks[2].href.includes("package=net.one97.paytm;"));
    for (const link of androidLinks) {
      assert.equal(queryParams(link.href).toString(), baseParams.toString());
      assert.ok(link.href.includes("S.browser_fallback_url=https%3A%2F%2Fexample.invalid%2Fadmin%2Fbreeze-admin%2Fpayments%2Fdiagnose;end;"));
    }
  }
});

test("detectDiagnosticPlatform identifies Android vs iOS", () => {
  assert.equal(detectDiagnosticPlatform("Mozilla/5.0 (Linux; Android 14; Pixel 8)"), "android");
  assert.equal(detectDiagnosticPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)"), "ios");
});
