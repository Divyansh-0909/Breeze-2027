import path from "node:path";
import { tmpdir } from "node:os";
import { mkdir } from "node:fs/promises";
import type { Bbox, Line, PSM, Worker } from "tesseract.js";
import { moneyToPaise, orderReferences, receiptBankReference } from "./core";
import { extractReceiptEvidence } from "./receipt";

type ReceiptImage = { data: Buffer; width: number; height: number };

export class ReceiptImageError extends Error {}

async function prepareReceiptImage(data: Buffer): Promise<ReceiptImage> {
  const sharp = (await import("sharp")).default;
  const prepared = await sharp(data, { limitInputPixels: 16000000, failOn: "warning" })
    .rotate().flatten({ background: "#fff" }).resize({ width: 2200, height: 3200, fit: "inside", withoutEnlargement: true })
    .png().toBuffer({ resolveWithObject: true }).catch(() => { throw new ReceiptImageError("The receipt image could not be decoded."); });
  return { data: prepared.data, width: prepared.info.width, height: prepared.info.height };
}

async function withReceiptWorker<T>(data: Buffer, run: (worker: Worker, image: ReceiptImage, modes: typeof PSM) => Promise<T>) {
  const image = await prepareReceiptImage(data);
  const cachePath = process.env.PAYMENT_OCR_CACHE || path.join(tmpdir(), ".payment-ocr-cache");
  await mkdir(cachePath, { recursive: true });
  const { createWorker, PSM: modes } = await import("tesseract.js");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finished = false;
  let activeWorker: Worker | undefined;
  const work = createWorker("eng", 1, { cachePath }).then(async worker => {
    if (finished) {
      await worker.terminate();
      throw new Error("Receipt reading timed out.");
    }
    activeWorker = worker;
    try { return await run(worker, image, modes); }
    finally {
      if (activeWorker === worker) {
        activeWorker = undefined;
        await worker.terminate();
      }
    }
  });
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const worker = activeWorker;
          activeWorker = undefined;
          void worker?.terminate().catch(() => {});
          reject(new Error("Receipt reading timed out. Submit the image for team review."));
        }, 25000);
      }),
    ]);
  } finally {
    finished = true;
    clearTimeout(timer);
  }
}

function positionedPartyLine(line: Line) {
  if (!/^(?:To|From)\s*:/i.test(line.text)) return line.text;
  const height = line.bbox.y1 - line.bbox.y0;
  const gap = line.words.findIndex((word, index) => index >= 2 && word.bbox.x0 - line.words[index - 1].bbox.x1 > 2.6 * height);
  return gap < 0 ? line.text : line.words.slice(0, gap).map(word => word.text).join(" ");
}

function normalizedBox(box: Bbox, image: ReceiptImage) {
  return { left: box.x0 / image.width, top: box.y0 / image.height, right: box.x1 / image.width, bottom: box.y1 / image.height };
}

async function focusedLine(worker: Worker, image: ReceiptImage, mode: PSM, box: Bbox, options: { whitelist?: string; scale?: number; threshold?: number } = {}) {
  const { whitelist = "", scale = 2, threshold } = options;
  const sharp = (await import("sharp")).default;
  const left = Math.max(0, Math.floor(box.x0));
  const top = Math.max(0, Math.floor(box.y0));
  const width = Math.min(image.width - left, Math.ceil(box.x1) - left);
  const height = Math.min(image.height - top, Math.ceil(box.y1) - top);
  if (width < 5 || height < 5) return "";
  let pipeline = sharp(image.data).extract({ left, top, width, height }).resize({ width: width * scale }).greyscale();
  if (threshold !== undefined) pipeline = pipeline.threshold(threshold);
  const crop = await pipeline.png().toBuffer();
  await worker.setParameters({ tessedit_pageseg_mode: mode, tessedit_char_whitelist: whitelist });
  return (await worker.recognize(crop)).data.text.trim();
}


async function amountDigitsBox(image: ReceiptImage, bounds: Bbox) {
  const left = Math.max(0, Math.floor(bounds.x0)), top = Math.max(0, Math.floor(bounds.y0));
  const width = Math.min(image.width - left, Math.ceil(bounds.x1) - left);
  const height = Math.min(image.height - top, Math.ceil(bounds.y1) - top);
  if (width < 40 || height < 20) return null;

  const sharp = (await import("sharp")).default;
  const pixels = await sharp(image.data).extract({ left, top, width, height }).greyscale().raw().toBuffer();
  const dark = pixels[Math.floor(width / 8)] < 128;
  const isInk = (x: number, y: number) => dark ? pixels[y * width + x] > 190 : pixels[y * width + x] < 105;
  const columns = Array.from({ length: width }, (_, x) => {
    let count = 0;
    for (let y = 0; y < height; y++) if (isInk(x, y)) count++;
    return count >= 3;
  });
  const first = columns.indexOf(true), last = columns.lastIndexOf(true);
  if (first < 0 || last - first < 15) return null;
  let gap: number | undefined;
  for (let x = first + 8; x < last - 8; x++) {
    if (!columns[x] && columns.slice(x, x + 5).every(v => !v)) {
      const next = columns.indexOf(true, x + 5);
      if (next > first + 12) { gap = next; break; }
    }
  }
  if (gap === undefined) return null;
  let inkTop = height, inkBottom = 0;
  for (let y = 0; y < height; y++) {
    for (let x = gap; x <= last; x++) if (isInk(x, y)) {
      inkTop = Math.min(inkTop, y);
      inkBottom = Math.max(inkBottom, y);
    }
  }
  if (inkBottom - inkTop < 12) return null;
  return { x0: left + gap - 4, x1: left + last + 5, y0: top + inkTop - 4, y1: top + inkBottom + 5 };
}

export async function receiptText(data: Buffer) {
  return withReceiptWorker(data, async (worker, image) => (await worker.recognize(image.data)).data.text);
}

export async function readReceiptEvidence(data: Buffer) {
  return withReceiptWorker(data, async (worker, image, modes) => {
    const first = (await worker.recognize(image.data, {}, { text: true, blocks: true })).data;
    const lines = first.blocks?.flatMap(block => block.paragraphs.flatMap(p => p.lines)) ?? [];
    const text = lines.length ? lines.map(positionedPartyLine).join("\n") : first.text;
    const evidence = extractReceiptEvidence(text);
    const refIndex = lines.findIndex(line => /\b(?:UPI\s+(?:ref(?:erence)?|transaction)|UTR|RRN)\b/i.test(line.text));
    const noteLine = lines.find(line => /\bBREEZE\b/i.test(line.text));

    if (refIndex >= 0) {
      const label = lines[refIndex];
      const next = lines[refIndex + 1];
      const sameLine = /\d{12}\b/.test(label.text);
      const closeNext = next && next.bbox.y0 > label.bbox.y0 && next.bbox.y0 - label.bbox.y1 < 2 * (label.bbox.y1 - label.bbox.y0);
      const target = !sameLine && closeNext ? next : label;
      evidence.bankReferenceBox = normalizedBox(target.bbox, image);
      if (!evidence.bankReference && target !== label && /^[\d\s*-]+$/.test(target.text.trim())) {
        const focused = await focusedLine(worker, image, modes.SINGLE_LINE, target.bbox, { whitelist: "0123456789" });
        evidence.bankReference = receiptBankReference("UTR: " + focused);
      }
    }

    if (noteLine) {
      evidence.orderNoteBox = normalizedBox(noteLine.bbox, image);
      if (!evidence.orderReference) {
        const word = noteLine.words.find(item => /BREEZE/i.test(item.text));
        const box = { x0: (word?.bbox.x0 ?? noteLine.bbox.x0) - 3,
          y0: noteLine.bbox.y0 - 10, x1: noteLine.bbox.x1 + 9, y1: noteLine.bbox.y1 + 10 };
        const whitelist = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+";
        const oneCode = (line: string) => {
          const codes = orderReferences(line.replace(/^BREEZE\+?/i, ""));
          return codes.length === 1 ? codes[0] : null;
        };
        const firstRead = oneCode(await focusedLine(worker, image, modes.SINGLE_LINE, box, { scale: 1, whitelist }));
        if (firstRead && firstRead === oneCode(await focusedLine(worker, image, modes.RAW_LINE, box, { threshold: 145, whitelist }))) {
          evidence.orderReference = firstRead;
        }
      }
    }

    if (!evidence.amountPaise && evidence.app) {
      const heading = lines.find(line => evidence.app === "Google Pay" ? /^To\s+/i.test(line.text) : /Money Sent Successfully/i.test(line.text));
      const lower = lines.find(line => evidence.app === "Paytm" && /\bRupees\b/i.test(line.text)) ?? noteLine
        ?? lines.find(line => /\bCompleted\b/i.test(line.text));
      if (heading && lower && lower.bbox.y0 > heading.bbox.y1 + 15 && lower.bbox.y0 < image.height * 0.55) {
        const bounds = {
          x0: image.width * 0.28, y0: heading.bbox.y1 + 5, x1: image.width * 0.64, y1: lower.bbox.y0 - 5,
        };
        const digits = evidence.app === "Google Pay" ? await amountDigitsBox(image, bounds) : null;
        const amount = await focusedLine(worker, image, modes.SINGLE_LINE, digits ?? {
          ...bounds, x0: image.width * 0.38, x1: image.width * 0.58,
        }, { whitelist: "0123456789.," });
        if (/^\d[\d,]*(?:\.\d{1,2})?$/.test(amount)) {
          try {
            const paise = moneyToPaise(amount);
            if (paise > BigInt(0)) evidence.amountPaise = paise.toString();
          } catch { /* Amount remains unavailable. */ }
        }
      }
    }
    return evidence;
  });
}
