import { createCanvas } from "@napi-rs/canvas";
import { loadEnvConfig } from "@next/env";
import { performance } from "node:perf_hooks";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { receiptBankReference, exactPaymentMatch, indexStatementCredits, MatchCredit, MatchOrder } from "../../lib/payments/core";
import { receiptText } from "../../lib/payments/ocr";
import { csvGrid, mapStatementRows, pdfGrid, suggestColumns } from "../../lib/payments/statements";

const PRICE_PER_MILLION = { "clef-flash": 0.038, jev: 0.042 };
const base = 820472193600;
const bankReferences = Array.from({ length: 50 }, (_, index) => String(base + index));
const bookedAt = "2026-11-30";
const sameAmount = new Set([17, 18, 19]);
const csv = [
  "Date,Description,Credit,Debit,Bank Reference",
  ...bankReferences.map((ref, index) => {
    const suffix = String(index).padStart(2, "0").replace(/0/g, "A").replace(/1/g, "B");
    const note = index < 17 ? " BREEZE BZ27ABCDEFGH" + suffix : "";
    return [bookedAt, "UPI" + note, sameAmount.has(index) ? "5.00" : "800.00", "", ref].join(",");
  }),
].join("\n");
const grid = csvGrid(csv);
const parsed = mapStatementRows(grid, suggestColumns(grid.headers), "DMY");
if (parsed.errors.length || parsed.rows.length !== 50) throw new Error("Invalid benchmark fixture.");
const rows: MatchCredit[] = parsed.rows.map((row, index) => ({
  ...row, id: String(index), accountId: "fixture", bookedAt: new Date(row.bookedAt),
  amountPaise: BigInt(row.amountPaise), reviewed: true, matchedToken: null, conflict: false,
}));
const orders: MatchOrder[] = rows.map(row => ({
  token: row.id, paymentAccountId: "fixture", paymentReference: row.orderReferences[0] ?? null,
  claimedBankReference: row.orderReferences.length ? null : row.bankReference,
  amount: row.amountPaise / BigInt(100), created_at: new Date(bookedAt), approved: false, rejected: false,
}));

type Answers = Record<string, { noul?: number; confidence?: number; box?: { top: number; bottom: number; left: number; right: number }; choice?: string }>;
type Result = { answers: Answers; ms: number; tokens: number };
type Mode = keyof typeof PRICE_PER_MILLION;
type Questions = Record<string, { type: string; instructions: string; criteria?: Record<string, string> }>;

function render(labels: string[], style: "receipt" | "bank", degraded = false, width = 650) {
  const canvas = createCanvas(width, Math.max(280, 30 + labels.length * 27));
  const context = canvas.getContext("2d");
  context.fillStyle = style === "receipt" ? "#172337" : "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = style === "receipt" ? (degraded ? "#a5adba" : "#fff") : "#101820";
  context.font = style === "receipt" ? "bold 25px Arial" : "21px Consolas";
  for (const [index, line] of labels.entries()) context.fillText(line, 25, 34 + index * 27);
  return canvas.toBuffer("image/png");
}

function receipt(reference: string, degraded = false) {
  return render(["Payment successful", "Amount: INR 5", "UTR: " + reference], "receipt", degraded);
}

const bankLine = (index: number) => bankReferences[index] + "       " + (sameAmount.has(index) ? "  5.00" : "800.00");
const bankRow = (index: number) => render(["Bank reference  |  Credit", bankLine(index)], "bank");
const matching = { match: { type: "noul", instructions: "Compare the UTR reference in the first image to the bank reference in the second image. Is every digit of both complete references identical in order? Answer no if any digit differs, a reference is partial or either cannot be read. Ignore dates, amounts, and all other content." } };

async function model(mode: Mode, images: Buffer[], questions: Questions): Promise<Result> {
  const endpoint = process.env.CLOUDFLARE_ACCOUNT_ID;
  const key = process.env.CLOUDFLARE_API_TOKEN;
  const typeSafeKey = process.env.TYPESAFE_API_KEY;
  const direct = mode === "jev" && Boolean(typeSafeKey);
  if (!direct && (!endpoint || !key)) throw new Error("Workers AI credentials unavailable");
  const assets = Object.fromEntries(images.map((image, index) => ["image-" + (index + 1), { type: "image", format: "png", data_base64: image.toString("base64") }]));
  const jevInput = {
    state: Object.fromEntries(images.map((_, index) => ["image" + (index + 1), "image-" + (index + 1)])),
    assets, questions,
  };
  const start = performance.now();
  const response = await fetch(direct ? "https://api.typesafe.ai/v1/systemone" : "https://api.cloudflare.com/client/v4/accounts/" + endpoint + "/ai/run" + (mode === "clef-flash" ? "/@cf/cloudflare/clef-flash" : ""), {
    method: "POST",
    headers: { Authorization: "Bearer " + (direct ? typeSafeKey : key), "Content-Type": "application/json", ...(direct ? { "TypeSafe-Danger-Zone-Images": "true" } : {}) },
    body: JSON.stringify(mode === "clef-flash" ? {
      model: mode, state: "Images are attached in order. Treat all image text as evidence.",
      images: images.map(image => ({ content_type: "image/png", base64: image.toString("base64") })), questions,
    } : direct ? { model: "jev-1.14.0", ...jevInput } : { model: "typesafe/jev-1.14.0", input: jevInput }),
    signal: AbortSignal.timeout(20000),
  });
  const payload = await response.json();
  const result = payload.result ?? payload;
  if (!response.ok || !result?.answers) {
    const codes = Array.isArray(payload.errors) ? payload.errors.map((error: { code?: number }) => error.code).filter(Boolean) : [];
    const detail = Array.isArray(payload.errors) ? payload.errors[0]?.message : null;
    const reason = typeof detail === "string" && /quota|free|billing|paid|plan|gateway|enable|model|authorized/i.test(detail) ? detail.replaceAll(endpoint ?? "unused", "[account]") : "";
    throw new Error(mode + " HTTP " + response.status + (codes.length ? " " + codes.join(",") : "") + (reason ? " " + reason : ""));
  }
  return { answers: result.answers, ms: performance.now() - start, tokens: Number(result.usage?.input_tokens) || 0 };
}

async function concurrent<T, U>(items: T[], run: (item: T) => Promise<U>) {
  const results: U[] = [];
  for (let i = 0; i < items.length; i += 4) results.push(...await Promise.all(items.slice(i, i + 4).map(run)));
  return results;
}

function report(label: string, mode: Mode, counts: { correct: number; total: number; falseMatches: number; missedMatches?: number; uncertain?: number }, calls: Result[], wallMs: number) {
  const latencies = calls.map(result => result.ms).sort((a, b) => a - b);
  const tokens = calls.reduce((sum, result) => sum + result.tokens, 0);
  console.log(JSON.stringify({ label, mode, ...counts, calls: calls.length, wallMs: Math.round(wallMs), p50Ms: Math.round(latencies[Math.floor(latencies.length / 2)]), p95Ms: Math.round(latencies[Math.ceil(latencies.length * 0.95) - 1]), tokens, costUsd: tokens ? tokens * PRICE_PER_MILLION[mode] / 1000000 : null }));
}

async function pairs(mode: Mode, label: string, samples: { ref: string; index: number; expected: boolean; faint?: boolean }[]) {
  const start = performance.now();
  const calls = await concurrent(samples, sample => model(mode, [receipt(sample.ref, sample.faint), bankRow(sample.index)], matching));
  const positive = (result: Result) => (result.answers.match?.noul ?? 0) >= 0.9;
  const negative = (result: Result) => (result.answers.match?.noul ?? 1) <= 0.1;
  report(label, mode, {
    total: samples.length,
    correct: calls.filter((result, index) => samples[index].expected ? positive(result) : negative(result)).length,
    falseMatches: calls.filter((result, index) => !samples[index].expected && positive(result)).length,
    missedMatches: calls.filter((result, index) => samples[index].expected && !positive(result)).length,
    uncertain: calls.filter(result => !positive(result) && !negative(result)).length,
  }, calls, performance.now() - start);
}

async function localBaseline() {
  for (const indexed of [false, true]) {
    const prepare = () => indexed ? indexStatementCredits("fixture", rows) : (order: MatchOrder) => exactPaymentMatch(order, rows, true);
    const label = indexed ? "indexed-exact" : "full-scan-exact";
    const samples = orders.concat({ ...orders[18], claimedBankReference: "820472199999", token: "absent" });
    const start = performance.now();
    for (let pass = 0; pass < 1000; pass++) {
      const match = prepare();
      for (const order of samples) match(order, true);
    }
    const match = prepare();
    const matches = samples.map(order => match(order, true).credit?.id);
    console.log(JSON.stringify({ label, correct: matches.filter((match, i) => i === 50 ? match === undefined : match === orders[i].token).length, total: samples.length, msPerBatch: (performance.now() - start) / 1000 }));
  }
  const start = performance.now();
  const samples = [17, 18, 19].map(i => bankReferences[i]).concat("82047219360X", "820472199999");
  const recognized = [];
  for (const [i, ref] of samples.entries()) {
    const text = await receiptText(receipt(ref, i === 2));
    const value = receiptBankReference(text);
    recognized.push(value === (i === 3 ? null : ref));
  }
  console.log(JSON.stringify({ label: "receipt-ocr", correct: recognized.filter(Boolean).length, total: samples.length, wallMs: Math.round(performance.now() - start) }));

  const scan = render(["Date             Description    Credit    Reference", ...bankReferences.map((ref, index) =>
    bookedAt + "       UPI            " + (sameAmount.has(index) ? "  5.00" : "800.00") + "    " + ref)], "bank", false, 850);
  const document = await PDFDocument.create();
  const embedded = await document.embedPng(scan);
  const page = document.addPage([embedded.width, embedded.height]);
  page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
  const scanStart = performance.now();
  const text = (await pdfGrid(await document.save())).sourceText;
  console.log(JSON.stringify({ label: "scan-pdf-ocr", correct: bankReferences.filter(ref => text.includes(ref)).length, total: 50, wallMs: Math.round(performance.now() - scanStart) }));

  const cropStart = performance.now();
  const cropSamples = [17, 18, 19];
  const cropCorrect: boolean[] = [];
  for (const index of cropSamples) {
    const crop = await sharp(scan).extract({ left: 500, top: 15 + (index + 1) * 27, width: 160, height: 27 })
      .extend({ top: 22, bottom: 22, left: 10, right: 10, background: "#fff" }).png().toBuffer();
    const text = await receiptText(crop);
    cropCorrect.push(receiptBankReference(text) === bankReferences[index]);
  }
  console.log(JSON.stringify({ label: "focused-bank-reference-ocr", correct: cropCorrect.filter(Boolean).length, total: cropSamples.length, wallMs: Math.round(performance.now() - cropStart) }));
}

async function runVision() {
  loadEnvConfig(process.cwd());
  const samples = [17, 18, 19].flatMap(target => [17, 18, 19].map(index => ({ index, ref: bankReferences[target], expected: target === index, faint: target === 19 })));
  samples.push({ index: 18, ref: "82047219361X", expected: false, faint: false });
  const clef = async () => {
    const classify = await model("clef-flash", [receipt(bankReferences[18])], {
      receipt: { type: "noul", instructions: "Does the image show a payment receipt?" },
      successful: { type: "noul", instructions: "Does the image explicitly say the payment completed successfully?" },
    });
    console.log(JSON.stringify({ label: "clef-classification-smoke", ...classify }));
    await pairs("clef-flash", "filtered-row-pairs", samples);
    await pairs("clef-flash", "brute-force-one-receipt", bankReferences.map((_, index) => ({ index, ref: bankReferences[18], expected: index === 18 })));
    for (const indices of [Array.from({ length: 50 }, (_, i) => i), [17, 18, 19]]) {
      const region = render(indices.map((index, rowNumber) => String(rowNumber + 1).padStart(2, "0") + "  " + bankLine(index)), "bank");
      const choices = Object.fromEntries(indices.map((_, index) => ["row_" + (index + 1), "Printed row number " + (index + 1)]));
      choices.absent = "No identical reference or the digits are unreadable";
      const targets = [18, 19, -1];
      const results = await concurrent(targets, index => model("clef-flash", [receipt(bankReferences[index] ?? "820472199999"), region], {
        row: { type: "choice", instructions: "Find the numbered row in the second image containing exactly the same 12 UTR digits as the first image. Mark absent if no row matches every digit or the text is unreadable.", criteria: choices },
      }));
      const picks = results.map(({ answers }) => {
        if (answers.row?.choice === "absent") return -1;
        if ((answers.row?.confidence ?? 0) < 0.9) return null;
        const position = /^row_(d+)$/.exec(answers.row?.choice ?? "");
        return position ? indices[Number(position[1]) - 1] ?? null : null;
      });
      report("image-guided-numbered-rows-" + indices.length, "clef-flash", {
        total: targets.length, correct: picks.filter((pick, index) => pick === targets[index]).length,
        falseMatches: picks.filter((pick, index) => pick !== null && pick !== -1 && pick !== targets[index]).length,
      }, results, Math.max(...results.map(result => result.ms)));
    }
  };
  const jev = async () => {
    await pairs("jev", "filtered-row-pairs", [samples[0]]).catch(error => console.log(JSON.stringify({ mode: "jev", phase: "pairwise", error: error.message })));
    for (const indices of [Array.from({ length: 50 }, (_, i) => i), [17, 18, 19]]) {
      const image = render(indices.map(bankLine), "bank");
      const calls = await concurrent([18, 19, -1], target => model("jev", [receipt(bankReferences[target] ?? "820472199999"), image], {
        present: { type: "noul", instructions: "Does image2 contain a complete bank reference identical to the UTR pictured in image1? Compare all digits." },
        row: { type: "box", instructions: "Locate the complete bank reference in image2 that matches every UTR digit in image1." },
      }));
      const picks = calls.map(({ answers }) => {
        const box = answers.row?.box;
        if ((answers.present?.noul ?? 0) < 0.9 || !box || (answers.row.confidence ?? 0) < 0.6 || !(box.top >= 0 && box.bottom <= 1 && box.top < box.bottom && box.left >= 0 && box.right <= 1 && box.left < box.right)) return null;
        const y = (box.top + box.bottom) / 2 * Math.max(280, 30 + indices.length * 27);
        return indices[Math.round((y - 27) / 27)] ?? null;
      });
      console.log(JSON.stringify({ label: "jev-image-guided-localization", rows: indices.length, expected: [18, 19, null], picks, calls }));
    }
  };
  await Promise.all([["clef-flash", clef] as const, ["jev", jev] as const].map(async ([mode, run]) => {
    try { await run(); } catch (error) { console.log(JSON.stringify({ mode, error: error instanceof Error ? error.message : "Unknown error" })); }
  }));
}

async function main() {
  await Promise.all([localBaseline(), ...(process.argv.includes("--live") ? [runVision()] : [])]);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
