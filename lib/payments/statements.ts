import Papa from "papaparse";
import { paytmPdfGrid, StatementEvidence } from "./paytm-statement";
import { bankReferenceFromText, moneyToPaise, normalizeBankReference, orderReferences, sha256, statementDate } from "./core";

export type ColumnMap = { date: number; description: number; credit: number; debit: number; amount: number; direction: number; reference: number };
export type StatementGrid = { headers: string[]; rows: string[][]; warnings: string[]; sourceText: string; format: string; statementEvidence?: StatementEvidence[] };
export type StatementRow = {
  bookedAt: string; amountPaise: string; direction: "CREDIT" | "DEBIT";
  bankReference: string | null; description: string; orderReferences: string[];
  rowHash: string; identity: string; sourceRow: number; statementEvidence?: StatementEvidence;
};

export function csvGrid(text: string): StatementGrid {
  const result = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: "greedy" });
  if (result.errors.length) throw new Error(`CSV could not be read: ${result.errors[0].message}`);
  if (result.data.length < 2 || result.data.length > 15001) throw new Error("Upload a CSV containing a header and 1–15,000 statement rows.");
  const headerRow = result.data.findIndex(row => row.some(cell => /date/i.test(cell)) && row.some(cell => /credit|deposit|amount/i.test(cell)));
  const start = headerRow < 0 ? 0 : headerRow;
  const headers = result.data[start].map(cell => cell.trim());
  if (headers.length < 3 || headers.length > 40) throw new Error("The statement needs at least three columns and no more than forty.");
  return { headers, rows: result.data.slice(start + 1), warnings: start ? ["Bank heading rows were skipped. Confirm the selected account and column mapping."] : [], sourceText: text, format: "CSV" };
}

export function suggestColumns(headers: string[]): ColumnMap {
  const find = (pattern: RegExp) => headers.findIndex(header => pattern.test(header.trim()));
  return {
    date: find(/^(?:transaction |txn |booking |value )?date$/i),
    description: find(/description|narration|particular|remark|details/i),
    credit: find(/credit|deposit/i), debit: find(/debit|withdraw/i),
    amount: find(/^amount(?:\s*\(.*\))?$/i), direction: find(/^(?:type|direction|dr.?cr|cr.?dr)$/i),
    reference: find(/^(?:bank reference|reference|reference no\.?|utr|rrn|ref(?:erence)?\.?\s*(?:number|no\.?))$/i),
  };
}

export function mapStatementRows(grid: Pick<StatementGrid, "headers" | "rows" | "statementEvidence">, columns: ColumnMap, dateOrder: "DMY" | "MDY") {
  if (columns.date < 0 || columns.description < 0 || (columns.credit < 0 && (columns.amount < 0 || columns.direction < 0))) {
    throw new Error("Map a date, description, and either credit/debit columns or an amount plus credit/debit direction.");
  }
  const selected = Object.values(columns).filter(index => index >= 0);
  if (selected.some(index => !Number.isInteger(index) || index >= grid.headers.length) || new Set(selected).size !== selected.length) {
    throw new Error("Each mapped field must use a different valid column.");
  }
  const rows: StatementRow[] = [], errors: { row: number; message: string }[] = [];
  let ignored = 0;
  grid.rows.forEach((cells, index) => {
    try {
      if (cells.every(cell => !cell.trim())) { ignored++; return; }
      if (selected.every(column => (cells[column] || "").trim() === grid.headers[column].trim())) { ignored++; return; }
      const get = (column: number) => column < 0 ? "" : (cells[column] || "").trim();
      const dateText = get(columns.date), description = get(columns.description);
      if (!dateText && /opening balance|closing balance|total|page \d/i.test(cells.join(" "))) { ignored++; return; }
      const bookedAt = statementDate(dateText, dateOrder).toISOString();
      if (!description || description.length > 4000) throw new Error("A transaction description is missing or too long.");
      let amount: bigint, direction: "CREDIT" | "DEBIT";
      if (columns.credit >= 0) {
        const credit = get(columns.credit), debit = get(columns.debit);
        const parse = (value: string) => !value || /^(?:-|—|0(?:\.00)?)$/.test(value) ? BigInt(0) : moneyToPaise(value);
        const incoming = parse(credit), outgoing = parse(debit);
        if (incoming > BigInt(0) && outgoing > BigInt(0)) throw new Error("Both debit and credit contain money.");
        if (incoming === BigInt(0) && outgoing === BigInt(0)) { ignored++; return; }
        direction = incoming > BigInt(0) ? "CREDIT" : "DEBIT";
        amount = incoming > BigInt(0) ? incoming : outgoing;
      } else {
        const type = get(columns.direction).toUpperCase();
        if (/^(?:CR|CREDIT|C)$/.test(type)) direction = "CREDIT";
        else if (/^(?:DR|DEBIT|D)$/.test(type)) direction = "DEBIT";
        else throw new Error("Transaction direction must explicitly identify CREDIT/CR or DEBIT/DR.");
        amount = moneyToPaise(get(columns.amount));
        if (amount === BigInt(0)) { ignored++; return; }
      }
      const reference = get(columns.reference);
      const bankReference = reference ? normalizeBankReference(reference) : bankReferenceFromText(description);
      const canonical = `${bookedAt}|${amount}|${direction}|${bankReference || ""}|${description}`;
      const rowHash = sha256(canonical);
      rows.push({ bookedAt, amountPaise: amount.toString(), direction, bankReference, description, orderReferences: orderReferences(description), rowHash,
        identity: bankReference ? `${direction}:${bankReference}` : `ROW:${rowHash}`, sourceRow: index + 2,
        ...(grid.statementEvidence?.[index] ? { statementEvidence: grid.statementEvidence[index] } : {}), });
    } catch (error) { errors.push({ row: index + 2, message: error instanceof Error ? error.message : "Invalid row" }); }
  });
  return { rows, errors, ignored };
}

export class MinimalDOMMatrix {
  a = 1; b = 0; c = 0; d = 1; e = 0; f = 0;
  m31 = 0; m32 = 0; m33 = 1; m34 = 0;
  m13 = 0; m14 = 0; m23 = 0; m24 = 0;
  m43 = 0; m44 = 1;
  is2D = true;

  constructor(init?: number[] | Partial<MinimalDOMMatrix>) {
    if (!init) return;
    if (Array.isArray(init)) {
      if (init.length === 6) {
        [this.a, this.b, this.c, this.d, this.e, this.f] = init;
      } else if (init.length === 16) {
        this.a = init[0]; this.b = init[1]; this.m13 = init[2]; this.m14 = init[3];
        this.c = init[4]; this.d = init[5]; this.m23 = init[6]; this.m24 = init[7];
        this.m31 = init[8]; this.m32 = init[9]; this.m33 = init[10]; this.m34 = init[11];
        this.e = init[12]; this.f = init[13]; this.m43 = init[14]; this.m44 = init[15];
        this.is2D = init[2] === 0 && init[3] === 0 && init[6] === 0 && init[7] === 0 && init[8] === 0 && init[9] === 0 && init[10] === 1 && init[11] === 0 && init[14] === 0 && init[15] === 1;
      }
      return;
    }
    this.a = init.a ?? init.m11 ?? 1;
    this.b = init.b ?? init.m12 ?? 0;
    this.c = init.c ?? init.m21 ?? 0;
    this.d = init.d ?? init.m22 ?? 1;
    this.e = init.e ?? init.m41 ?? 0;
    this.f = init.f ?? init.m42 ?? 0;
  }

  get m11() { return this.a; } set m11(v: number) { this.a = v; }
  get m12() { return this.b; } set m12(v: number) { this.b = v; }
  get m21() { return this.c; } set m21(v: number) { this.c = v; }
  get m22() { return this.d; } set m22(v: number) { this.d = v; }
  get m41() { return this.e; } set m41(v: number) { this.e = v; }
  get m42() { return this.f; } set m42(v: number) { this.f = v; }
  get isIdentity() { return this.a === 1 && this.b === 0 && this.c === 0 && this.d === 1 && this.e === 0 && this.f === 0 && this.is2D; }

  static fromMatrix(other?: number[] | Partial<MinimalDOMMatrix>) { return new MinimalDOMMatrix(other); }

  multiplySelf(other?: number[] | Partial<MinimalDOMMatrix>) {
    const m = new MinimalDOMMatrix(other);
    const { a, b, c, d, e, f } = this;
    this.a = a * m.a + c * m.b;
    this.b = b * m.a + d * m.b;
    this.c = a * m.c + c * m.d;
    this.d = b * m.c + d * m.d;
    this.e = a * m.e + c * m.f + e;
    this.f = b * m.e + d * m.f + f;
    return this;
  }

  preMultiplySelf(other?: number[] | Partial<MinimalDOMMatrix>) {
    const m = new MinimalDOMMatrix(other);
    const { a, b, c, d, e, f } = this;
    this.a = m.a * a + m.c * b;
    this.b = m.b * a + m.d * b;
    this.c = m.a * c + m.c * d;
    this.d = m.b * c + m.d * d;
    this.e = m.a * e + m.c * f + m.e;
    this.f = m.b * e + m.d * f + m.f;
    return this;
  }

  multiply(other?: number[] | Partial<MinimalDOMMatrix>) { return new MinimalDOMMatrix(this).multiplySelf(other); }
  translateSelf(tx = 0, ty = 0) { return this.multiplySelf([1, 0, 0, 1, tx, ty]); }
  translate(tx = 0, ty = 0) { return new MinimalDOMMatrix(this).translateSelf(tx, ty); }
  scaleSelf(sx = 1, sy = sx) { return this.multiplySelf([sx, 0, 0, sy, 0, 0]); }
  scale(sx = 1, sy = sx) { return new MinimalDOMMatrix(this).scaleSelf(sx, sy); }
  rotateSelf(angle = 0) {
    const rad = (angle * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad);
    return this.multiplySelf([cos, sin, -sin, cos, 0, 0]);
  }
  rotate(angle = 0) { return new MinimalDOMMatrix(this).rotateSelf(angle); }

  invertSelf() {
    const det = this.a * this.d - this.b * this.c;
    if (!det) {
      this.a = this.b = this.c = this.d = this.e = this.f = Number.NaN;
      return this;
    }
    const { a, b, c, d, e, f } = this;
    this.a = d / det;
    this.b = -b / det;
    this.c = -c / det;
    this.d = a / det;
    this.e = (c * f - d * e) / det;
    this.f = (b * e - a * f) / det;
    return this;
  }

  inverse() { return new MinimalDOMMatrix(this).invertSelf(); }
  transformPoint(point?: { x?: number; y?: number; z?: number; w?: number }) {
    const x = point?.x ?? 0, y = point?.y ?? 0;
    return { x: this.a * x + this.c * y + this.e, y: this.b * x + this.d * y + this.f, z: point?.z ?? 0, w: point?.w ?? 1 };
  }
  toFloat32Array() { return new Float32Array([this.a, this.b, 0, 0, this.c, this.d, 0, 0, 0, 0, 1, 0, this.e, this.f, 0, 1]); }
  toFloat64Array() { return new Float64Array([this.a, this.b, 0, 0, this.c, this.d, 0, 0, 0, 0, 1, 0, this.e, this.f, 0, 1]); }
}

let cachedPdfWorkerUrl: string | undefined;
let cachedWorkerMessageHandler: unknown;

/** Ensures DOMMatrix/Canvas and pdf.js worker globals exist in Node/serverless environments before importing pdf-parse/pdfjs-dist. */
export async function ensurePdfRuntimeGlobals(): Promise<string | undefined> {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.DOMMatrix !== "function" || typeof g.ImageData !== "function" || typeof g.Path2D !== "function") {
    try {
      const canvas = await import("@napi-rs/canvas");
      if (typeof g.DOMMatrix !== "function" && canvas.DOMMatrix) g.DOMMatrix = canvas.DOMMatrix;
      if (typeof g.ImageData !== "function" && canvas.ImageData) g.ImageData = canvas.ImageData;
      if (typeof g.Path2D !== "function" && canvas.Path2D) g.Path2D = canvas.Path2D;
    } catch {
      // Optional native canvas package unavailable; fall back to pure-JS DOMMatrix for text PDF parsing.
    }
  }
  if (typeof g.DOMMatrix !== "function") {
    g.DOMMatrix = MinimalDOMMatrix;
  }

  const currentWorker = g.pdfjsWorker as { WorkerMessageHandler?: unknown } | undefined;
  if (typeof currentWorker?.WorkerMessageHandler !== "function") {
    if (typeof cachedWorkerMessageHandler === "function") {
      g.pdfjsWorker = { WorkerMessageHandler: cachedWorkerMessageHandler };
    } else {
      let workerUrl: string | undefined;
      try {
        // @ts-expect-error -- pdf-parse/worker subpath export isn't resolved under TS moduleResolution: "node"
        const { getData } = (await import("pdf-parse/worker")) as {
          getData?: () => string;
        };
        workerUrl = typeof getData === "function" ? getData() : undefined;
      } catch {
        // pdf-parse/worker statically imports @napi-rs/canvas; extract its inlined data-URL worker as a pure-JS fallback.
        try {
          const nodeModule = await import("node:module");
          const createRequire =
            (nodeModule as unknown as { createRequire?: typeof nodeModule.default.createRequire })
              .createRequire ?? nodeModule.default.createRequire;
          const { readFile } = await import("node:fs/promises");
          const path = await import("node:path");
          const req = createRequire(import.meta.url);
          const workerFile = path.resolve(
            path.dirname(req.resolve("pdf-parse")),
            "../../worker/esm/index.js"
          );
          const workerSource = await readFile(workerFile, "utf8");
          const match = workerSource.match(/"(data:text\/javascript;base64,[^"]+)"/);
          workerUrl = match?.[1];
        } catch {
          workerUrl = undefined;
        }
      }
      if (workerUrl) {
        cachedPdfWorkerUrl = workerUrl;
        const workerMod = (await import(/* webpackIgnore: true */ workerUrl)) as {
          WorkerMessageHandler?: unknown;
        };
        if (typeof workerMod.WorkerMessageHandler === "function") {
          cachedWorkerMessageHandler = workerMod.WorkerMessageHandler;
          g.pdfjsWorker = { WorkerMessageHandler: workerMod.WorkerMessageHandler };
        }
      }
    }
  }

  return cachedPdfWorkerUrl;
}

export async function pdfGrid(data: Uint8Array): Promise<StatementGrid> {
  const workerUrl = await ensurePdfRuntimeGlobals();
  const { PDFParse } = await import("pdf-parse");
  if (workerUrl && typeof PDFParse.setWorker === "function") {
    PDFParse.setWorker(workerUrl);
  }
  const parser = new PDFParse({ data: data.slice() });
  try {
    const info = await parser.getInfo();
    if (info.total > 100) throw new Error("PDF statements are limited to 100 pages per upload. Split larger statements.");
    const text = await parser.getText({ cellSeparator: "\t", lineEnforce: true });
    const nativeText = text.pages.map(page => page.text).join("\n");
    const paytm = await paytmPdfGrid(data.slice(), nativeText);
    if (paytm) return paytm;
    const pages = text.pages.map(page => ({ ...page }));
    const warnings: string[] = ["Review PDF extraction against the original statement before importing. Wrapped descriptions and OCR can change columns or digits."];
    const hasDatedRows = pages.some(page => /^\s*(?:\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4}-\d{2}-\d{2})/m.test(page.text));
    const scanned = hasDatedRows ? pages.filter(page => !page.text.trim()) : pages;
    if (scanned.length) {
      if (scanned.length > 10) throw new Error("This PDF needs OCR. Upload up to 10 scanned pages at a time, or export CSV from your bank.");
      const { createWorker } = await import("tesseract.js");
      const { mkdir } = await import("node:fs/promises");
      const os = await import("node:os");
      const path = await import("node:path");
      const cachePath = process.env.PAYMENT_OCR_CACHE || path.join(os.tmpdir(), ".payment-ocr-cache");
      await mkdir(cachePath, { recursive: true });
      const worker = await createWorker("eng", 1, { cachePath });
      try {
        for (const page of scanned) {
          const screenshot = await parser.getScreenshot({ partial: [page.num], desiredWidth: 1800, imageDataUrl: false });
          const result = await worker.recognize(Buffer.from(screenshot.pages[0].data));
          page.text = result.data.text;
        }
        warnings.push("OCR was used. References and amounts MUST be checked against the original PDF.");
      } finally { await worker.terminate(); }
    }
    const sourceText = pages.map(page => scanned.length ? "Page " + page.num + "\n" + page.text : page.text).join("\n");
    const lines = sourceText.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const tableLines = lines.filter(line => line.includes("\t"));
    // A partial text-layer table would silently omit transactions from scanned pages.
    if (!scanned.length && tableLines.length > 1) {
      const grid = csvGrid(tableLines.map(line => line.split("\t").map(cell => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n"));
      return { ...grid, sourceText, format: "PDF", warnings: [...warnings, ...grid.warnings] };
    }
    // Keep verbatim text when no reliable table exists. The admin supplies corrected CSV;
    // never guess which of several monetary values is a credit.
    return { headers: [], rows: [], sourceText, format: "PDF", warnings: [...warnings, "No reliable table was found. Use the extracted text to prepare CSV with date, description, credit, debit, and bank reference columns."] };
  } finally { await parser.destroy(); }
}
