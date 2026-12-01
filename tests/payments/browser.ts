import { chromium, Page } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

async function main() {
  const artifactDir = process.env.PAYMENT_TEST_ARTIFACT_DIR || ".payment-test-artifacts";
  await mkdir(artifactDir, { recursive: true });
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  let lastPage: Page;
  const errors: string[] = [];
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    lastPage = page;
    const mutations: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => { if (/\/api\/(pay|checkout|breeze-admin)/.test(request.url())) mutations.push(request.url()); });
    await page.route("**/api/**", route => {
      if (!["GET", "HEAD"].includes(route.request().method())) {
        mutations.push(`${route.request().method()} ${route.request().url()}`);
        return route.abort();
      }
      return route.continue();
    });
    const base = process.env.PAYMENT_TEST_URL || "http://127.0.0.1:3000";
    await page.goto(`${base}/payments/preview`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Save your place. Make it official." }).waitFor();
    assert.equal(await page.getByAltText("Non-payment preview QR").count(), 0);
    await page.getByLabel("Full name", { exact: true }).fill("Example Student");
    await page.getByLabel("Email for confirmation").fill("example@example.invalid");
    await page.getByLabel("Phone number", { exact: true }).fill("9876543210");
    await page.getByLabel("College roll number").fill("TEST123");
    await page.getByLabel("College and graduation year").fill("Example College, 2027");
    await page.getByRole("button", { name: "Save details and show payment QR" }).click();
    await page.getByAltText("Non-payment preview QR").waitFor();
    await page.screenshot({ path: `${artifactDir}/customer-mobile.png`, fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.getByRole("button", { name: "I've paid — submit for verification" }).click();
    await page.getByText("Awaiting bank verification", { exact: true }).waitFor();
    await page.goto(`${base}/payments/admin-preview`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Bank statement matching" }).waitFor();
    assert.equal(await page.getByText("student@example.invalid").count(), 0);
    const mobileTabWidths = await page.evaluate(() =>
      ["All", "Pending", "Review", "Approved"].map(label => {
        const btn = Array.from(document.querySelectorAll("button")).find(b => b.textContent?.trim().startsWith(label));
        return btn ? Math.round(btn.getBoundingClientRect().width) : 0;
      })
    );
    assert.ok(mobileTabWidths.every(w => w > 120) && Math.max(...mobileTabWidths) - Math.min(...mobileTabWidths) <= 1, `Expected equal-width mobile tabs, got ${JSON.stringify(mobileTabWidths)}`);
    await page.getByRole("combobox", { name: "Filter queue by account" }).click();
    const firstOptionText = await page.getByRole("listbox").getByRole("option").first().innerText();
    assert.match(firstOptionText, /^All accounts/);
    await page.getByRole("listbox").getByRole("option", { name: /Sample receiving account/ }).click();
    await page.getByRole("button", { name: "Recheck" }).click();
    const mobileAlertRect = await page.locator('[aria-live="polite"]').evaluate(el => {
      const rect = el.getBoundingClientRect();
      return { parentTag: el.parentElement?.tagName, top: rect.top, right: rect.right, width: rect.width, innerWidth: window.innerWidth };
    });
    assert.equal(mobileAlertRect.parentTag, "BODY");
    assert.ok(mobileAlertRect.top >= 48 && mobileAlertRect.top <= 64, `Unexpected mobile alert top: ${mobileAlertRect.top}`);
    assert.ok(mobileAlertRect.right <= mobileAlertRect.innerWidth + 1 && mobileAlertRect.width <= 384, `Unexpected mobile alert rect: ${JSON.stringify(mobileAlertRect)}`);
    await page.getByRole("combobox", { name: "Filter queue by account" }).click();
    await page.getByRole("listbox").getByRole("option", { name: /All accounts/ }).click();
    await page.getByRole("button", { name: /Open details for BZ27ABCDEFGHJK/ }).click();
    await page.getByRole("dialog", { name: /BZ27ABCDEFGHJK/ }).waitFor();
    await page.getByText("student@example.invalid", { exact: true }).waitFor();
    await page.getByRole("heading", { name: "Payment proof" }).waitFor();
    assert.equal(await page.getByRole("link", { name: "Review payment proof" }).count(), 0);
    await page.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Add receiving account" }).click();
    await page.getByRole("dialog", { name: "Add receiving account" }).waitFor();
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: /All accounts/ }).click();
    await page.getByRole("dialog", { name: "Receiving accounts" }).waitFor();
    await page.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Load sample statement" }).click();
    await page.getByRole("button", { name: "Check & preview rows" }).click();
    await page.getByLabel("I confirm this bank statement belongs to", { exact: false }).check();
    await page.getByLabel("I checked the dates, amounts", { exact: false }).check();
    await page.getByRole("button", { name: "Import & match payments" }).click();
    await page.getByText("Already imported", { exact: true }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.screenshot({ path: `${artifactDir}/admin-mobile.png`, fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
    const desktopAlertRect = await page.locator('[aria-live="polite"]').evaluate(el => {
      const rect = el.getBoundingClientRect();
      return { top: rect.top, right: rect.right, left: rect.left, width: rect.width, innerWidth: window.innerWidth };
    });
    assert.ok(desktopAlertRect.top >= 48 && desktopAlertRect.top <= 64, `Unexpected desktop alert top: ${desktopAlertRect.top}`);
    assert.ok(desktopAlertRect.left >= desktopAlertRect.innerWidth - 420 && desktopAlertRect.right <= desktopAlertRect.innerWidth && desktopAlertRect.width <= 384, `Unexpected desktop alert rect: ${JSON.stringify(desktopAlertRect)}`);
    await page.screenshot({ path: `${artifactDir}/admin-desktop.png`, fullPage: true });
    assert.deepEqual(errors, []);
    assert.deepEqual(mutations, []);
    console.log("PASS: customer saves details before seeing QR, pending status, statement mapping/import preview, mobile overflow, and zero preview API mutations");
  } catch (error) {
    console.log({ pageErrors: errors, url: lastPage?.url(), text: (await lastPage?.locator("body").innerText())?.slice(0, 3000) });
    if (lastPage) await lastPage.screenshot({ path: `${artifactDir}/browser-failure.png`, fullPage: true });
    throw error;
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
