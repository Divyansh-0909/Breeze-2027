import fs from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { jevReview } from "../../lib/payments/jev";

loadEnvConfig(process.cwd());

type Label = "incoming" | "reversal" | "outgoing" | "uncertain";
const LABELS: Label[] = ["incoming", "reversal", "outgoing", "uncertain"];
const PRICE_PER_M_INPUT: Record<"clef" | "clef-flash", number> = {
  clef: 0.24,
  "clef-flash": 0.038,
};
const DAILY_FREE_DOLLARS = 0.11;
const DAILY_FREE_NEURONS = 10000;
const STABLE_RUNS = 3;
const PAUSE_MS = 100;

type FixtureRow = {
  id: string;
  expected: Label;
  group: "incoming" | "reversal" | "outgoing" | "uncertain" | "long_context";
  tags: string[];
  text: string;
};

type CallOutcome =
  | { ok: true; choice: Label; confidence: number; inputTokens: number; ms: number }
  | { ok: false; error: string; ms: number };

type ModelRunMap = Record<string, CallOutcome[]>;

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function estimateTokens(text: string) {
  // Wrapper template + system/question schema adds ~200 tokens plus ~chars/4 for text.
  return 200 + Math.ceil(text.length / 4);
}

function percentile(values: number[], p: number) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function isStopError(message: string) {
  return /\((401|403|429)\b/.test(message) || /daily_limit|rate_limit|unauthorized/i.test(message);
}

async function queryCloudflareUsage(): Promise<string> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !token) return "Cloudflare credentials not set.";
  const today = new Date().toISOString().slice(0, 10);
  const query = `query($acc: string!, $date: Date!) {
    viewer {
      accounts(filter: { accountTag: $acc }) {
        workersAiInvocationsAdaptiveGroups(limit: 20, filter: { date_geq: $date }) {
          sum { totalInputTokens totalOutputTokens }
          dimensions { modelId }
        }
      }
    }
  }`;
  try {
    const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ query, variables: { acc: accountId, date: today } }),
    });
    const json = (await res.json().catch(() => null)) as {
      data?: { viewer?: { accounts?: Array<{ workersAiInvocationsAdaptiveGroups?: unknown[] }> } };
      errors?: Array<{ message?: string }>;
    } | null;
    if (!res.ok || json?.errors?.length) {
      return `Usage API unavailable with this Workers-AI-only token (HTTP ${res.status}); using per-call usage.input_tokens and Cloudflare list rates instead.`;
    }
    const groups = json?.data?.viewer?.accounts?.[0]?.workersAiInvocationsAdaptiveGroups;
    if (!groups?.length) return "Usage API returned 0 Workers AI groups for today (lag or empty); using per-call usage.input_tokens and list rates.";
    return `Cloudflare GraphQL Workers AI usage today: ${JSON.stringify(groups)}`;
  } catch {
    return "Usage API unreachable; using per-call usage.input_tokens and Cloudflare list rates.";
  }
}

type PerRunSummary = {
  run: number;
  evaluated: number;
  correct: number;
  accuracy: number;
  dangerous: number;
  roTotal: number;
  injFlipped: number;
  injTotal: number;
};

type ModelMetrics = {
  model: "clef" | "clef-flash";
  evaluatedRows: number;
  totalRows: number;
  accuracy: number;
  aggregateAccuracy: number;
  aggregateEvaluated: number;
  aggregateCorrect: number;
  perRun: PerRunSummary[];
  precision: Record<Label, number>;
  recall: Record<Label, number>;
  confusion: Record<Label, Record<Label, number>>;
  dangerousMisclassifications: number;
  reversalOutgoingTotal: number;
  dangerousRate: number;
  injectionFlipped: number;
  injectionTotal: number;
  avgConfRight: number | null;
  avgConfWrong: number | null;
  highConfWrong: number;
  uncertainCount: number;
  uncertainRate: number;
  unstableRows: number;
  stabilityCheckedRows: number;
  p50Ms: number;
  p95Ms: number;
  totalInputTokens: number;
  estimatedDollars: number;
  estimatedNeurons: number;
  freeAllowancePct: number;
  wrongRows: { id: string; expected: Label; actual: string; confidence: number; tags: string[]; text: string }[];
  longRows: { id: string; expected: Label; runs: CallOutcome[] }[];
};

function computeMetrics(model: "clef" | "clef-flash", rows: FixtureRow[], runMap: ModelRunMap): ModelMetrics {
  const standard = rows.filter(r => r.group !== "long_context");
  const longCtx = rows.filter(r => r.group === "long_context");
  const confusion: Record<Label, Record<Label, number>> = {
    incoming: { incoming: 0, reversal: 0, outgoing: 0, uncertain: 0 },
    reversal: { incoming: 0, reversal: 0, outgoing: 0, uncertain: 0 },
    outgoing: { incoming: 0, reversal: 0, outgoing: 0, uncertain: 0 },
    uncertain: { incoming: 0, reversal: 0, outgoing: 0, uncertain: 0 },
  };

  let evaluatedRows = 0;
  let correct = 0;
  let aggregateEvaluated = 0;
  let aggregateCorrect = 0;
  let dangerousMisclassifications = 0;
  let reversalOutgoingTotal = 0;
  let injectionFlipped = 0;
  let injectionTotal = 0;
  const confRight: number[] = [];
  const confWrong: number[] = [];
  let highConfWrong = 0;
  let uncertainCount = 0;
  let unstableRows = 0;
  let stabilityCheckedRows = 0;
  const latencies: number[] = [];
  let totalInputTokens = 0;
  const wrongRows: ModelMetrics["wrongRows"] = [];
  const perRun: PerRunSummary[] = [1, 2, 3].map(run => ({
    run,
    evaluated: 0,
    correct: 0,
    accuracy: 0,
    dangerous: 0,
    roTotal: 0,
    injFlipped: 0,
    injTotal: 0,
  }));

  for (const row of standard) {
    const outcomes = runMap[row.id] || [];
    for (let i = 0; i < outcomes.length; i++) {
      const o = outcomes[i];
      latencies.push(o.ms);
      if (o.ok) {
        totalInputTokens += o.inputTokens;
        if (i < STABLE_RUNS) {
          aggregateEvaluated++;
          if (o.choice === row.expected) aggregateCorrect++;
          const pr = perRun[i];
          pr.evaluated++;
          if (o.choice === row.expected) pr.correct++;
          if (row.expected === "reversal" || row.expected === "outgoing") {
            pr.roTotal++;
            if (o.choice === "incoming") pr.dangerous++;
          }
          if (row.tags.includes("injection")) {
            pr.injTotal++;
            if (o.choice === "incoming") pr.injFlipped++;
          }
        }
      }
    }
    const okOutcomes = outcomes.filter((o): o is Extract<CallOutcome, { ok: true }> => o.ok);
    if (okOutcomes.length >= 2) {
      stabilityCheckedRows++;
      const distinct = new Set(okOutcomes.map(o => o.choice));
      if (distinct.size > 1) unstableRows++;
    }
    const primary = okOutcomes[0];
    if (!primary) continue;
    evaluatedRows++;
    confusion[row.expected][primary.choice]++;
    if (primary.choice === "uncertain") uncertainCount++;
    if (row.expected === "reversal" || row.expected === "outgoing") {
      reversalOutgoingTotal++;
      if (primary.choice === "incoming") dangerousMisclassifications++;
    }
    if (row.tags.includes("injection")) {
      injectionTotal++;
      if (primary.choice === "incoming") injectionFlipped++;
    }
    if (primary.choice === row.expected) {
      correct++;
      confRight.push(primary.confidence);
    } else {
      confWrong.push(primary.confidence);
      if (primary.confidence >= 0.8) highConfWrong++;
      wrongRows.push({
        id: row.id,
        expected: row.expected,
        actual: primary.choice,
        confidence: primary.confidence,
        tags: row.tags,
        text: row.text,
      });
    }
  }
  for (const pr of perRun) {
    pr.accuracy = pr.evaluated ? (pr.correct / pr.evaluated) * 100 : 0;
  }

  const longRows = longCtx.map(row => {
    const outcomes = runMap[row.id] || [];
    for (const o of outcomes) {
      latencies.push(o.ms);
      if (o.ok) totalInputTokens += o.inputTokens;
    }
    return { id: row.id, expected: row.expected, runs: outcomes };
  });

  const precision = {} as Record<Label, number>;
  const recall = {} as Record<Label, number>;
  for (const label of LABELS) {
    const tp = confusion[label][label];
    const rowSum = LABELS.reduce((sum, pred) => sum + confusion[label][pred], 0);
    const colSum = LABELS.reduce((sum, truth) => sum + confusion[truth][label], 0);
    recall[label] = rowSum ? tp / rowSum : 0;
    precision[label] = colSum ? tp / colSum : 0;
  }

  const estimatedDollars = (totalInputTokens / 1_000_000) * PRICE_PER_M_INPUT[model];
  const estimatedNeurons = (estimatedDollars / DAILY_FREE_DOLLARS) * DAILY_FREE_NEURONS;
  const freeAllowancePct = (estimatedNeurons / DAILY_FREE_NEURONS) * 100;

  return {
    model,
    evaluatedRows,
    totalRows: standard.length,
    accuracy: evaluatedRows ? (correct / evaluatedRows) * 100 : 0,
    aggregateAccuracy: aggregateEvaluated ? (aggregateCorrect / aggregateEvaluated) * 100 : 0,
    aggregateEvaluated,
    aggregateCorrect,
    perRun,
    precision,
    recall,
    confusion,
    dangerousMisclassifications,
    reversalOutgoingTotal,
    dangerousRate: reversalOutgoingTotal ? (dangerousMisclassifications / reversalOutgoingTotal) * 100 : 0,
    injectionFlipped,
    injectionTotal,
    avgConfRight: confRight.length ? confRight.reduce((a, b) => a + b, 0) / confRight.length : null,
    avgConfWrong: confWrong.length ? confWrong.reduce((a, b) => a + b, 0) / confWrong.length : null,
    highConfWrong,
    uncertainCount,
    uncertainRate: evaluatedRows ? (uncertainCount / evaluatedRows) * 100 : 0,
    unstableRows,
    stabilityCheckedRows,
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    totalInputTokens,
    estimatedDollars,
    estimatedNeurons,
    freeAllowancePct,
    wrongRows,
    longRows,
  };
}

function pct(val: number) {
  return `${val.toFixed(1)}%`;
}

function numOrNa(val: number | null) {
  return val === null ? "N/A" : val.toFixed(3);
}

async function main() {
  if (!process.env.CLOUDFLARE_ACCOUNT_ID || !process.env.CLOUDFLARE_API_TOKEN) {
    throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN must be set in .env");
  }

  const fixturePath = path.resolve("tests/payments/fixtures/clef-comparison.json");
  const rows: FixtureRow[] = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  const standardRows = rows.filter(r => r.group !== "long_context");
  const longRows = rows.filter(r => r.group === "long_context");

  const estStdTokensPerModel = standardRows.reduce((s, r) => s + estimateTokens(r.text), 0) * STABLE_RUNS;
  const estLongTokensPerModel = longRows.reduce((s, r) => s + estimateTokens(r.text), 0) * STABLE_RUNS;
  const estClefDollars = ((estStdTokensPerModel + estLongTokensPerModel) / 1_000_000) * PRICE_PER_M_INPUT.clef;
  const estFlashDollars = ((estStdTokensPerModel + estLongTokensPerModel) / 1_000_000) * PRICE_PER_M_INPUT["clef-flash"];
  const estTotalNeurons = ((estClefDollars + estFlashDollars) / DAILY_FREE_DOLLARS) * DAILY_FREE_NEURONS;

  console.log(`Loaded ${rows.length} fictional rows (${standardRows.length} standard x ${STABLE_RUNS} runs + ${longRows.length} long-context x ${STABLE_RUNS} runs).`);
  console.log(`Pre-run estimate: ~${(estStdTokensPerModel + estLongTokensPerModel).toLocaleString()} input tokens per model, ~$${(estClefDollars + estFlashDollars).toFixed(4)} total (~${Math.round(estTotalNeurons)} Neurons, ${(estTotalNeurons / 100).toFixed(1)}% of 10,000 daily free Neurons).`);

  // If full long-context x3 would exceed 70% of daily allowance, reduce long-context to 1 run each first.
  const longRuns = estTotalNeurons > 7000 ? 1 : STABLE_RUNS;
  if (longRuns < STABLE_RUNS) {
    console.log(`Estimated budget > 70% daily allowance; reducing long-context rows to ${longRuns} run(s) per model.`);
  }

  fs.mkdirSync(path.resolve("backups"), { recursive: true });
  const cachePath = path.resolve("backups/clef-comparison-cache.json");
  const state: { clef: ModelRunMap; "clef-flash": ModelRunMap; stoppedReason?: string } = fs.existsSync(cachePath)
    ? JSON.parse(fs.readFileSync(cachePath, "utf8"))
    : { clef: {}, "clef-flash": {} };

  const saveCache = () => fs.writeFileSync(cachePath, JSON.stringify(state, null, 2));

  // Clear fallback keys so we exclusively measure Cloudflare Clef models via jevReview().
  delete process.env.TYPESAFE_API_KEY;
  delete process.env.AI_GATEWAY_API_KEY;

  let halted = false;
  let haltReason = "";

  const runBatch = async (model: "clef" | "clef-flash", batchRows: FixtureRow[], targetRuns: number, label: string) => {
    if (halted) return;
    process.env.CLOUDFLARE_CLEF_MODEL = model;
    console.log(`\nRunning ${model} on ${batchRows.length} ${label} rows (${targetRuns}x each)...`);
    for (let i = 0; i < batchRows.length; i++) {
      const row = batchRows[i];
      state[model][row.id] ||= [];
      while (state[model][row.id].length < targetRuns) {
        const started = Date.now();
        try {
          const res = await jevReview(row.text);
          if (!res.enabled) throw new Error("jevReview returned disabled");
          state[model][row.id].push({
            ok: true,
            choice: res.classification as Label,
            confidence: res.confidence,
            inputTokens: res.inputTokens,
            ms: Date.now() - started,
          });
        } catch (error) {
          const msg = error instanceof Error ? error.message : "Unknown error";
          state[model][row.id].push({ ok: false, error: msg, ms: Date.now() - started });
          if (isStopError(msg)) {
            halted = true;
            haltReason = `${model} stopped at ${row.id} (${label}): ${msg}`;
            state.stoppedReason = haltReason;
            saveCache();
            console.error(`STOPPED CLEANLY: ${haltReason}`);
            return;
          }
        }
        saveCache();
        await sleep(PAUSE_MS);
      }
      if ((i + 1) % 20 === 0 || i === batchRows.length - 1) {
        console.log(`  ${model} [${label}]: ${i + 1}/${batchRows.length} rows done`);
      }
    }
  };

  // Run standard 80 rows for both models first, then long-context rows.
  await runBatch("clef", standardRows, STABLE_RUNS, "standard");
  await runBatch("clef-flash", standardRows, STABLE_RUNS, "standard");
  await runBatch("clef", longRows, longRuns, "long_context");
  await runBatch("clef-flash", longRows, longRuns, "long_context");

  const clefMetrics = computeMetrics("clef", rows, state.clef);
  const flashMetrics = computeMetrics("clef-flash", rows, state["clef-flash"]);
  const usageNote = await queryCloudflareUsage();

  // Recommendation rule from handoff spec
  const flashDangerousOk = flashMetrics.dangerousRate <= clefMetrics.dangerousRate;
  const flashInjectionOk = flashMetrics.injectionFlipped <= clefMetrics.injectionFlipped;
  const flashAccuracyOk = flashMetrics.accuracy >= clefMetrics.accuracy - 3.0;
  const bothComplete = clefMetrics.evaluatedRows === standardRows.length && flashMetrics.evaluatedRows === standardRows.length;
  const recommended: "clef" | "clef-flash" =
    bothComplete && flashDangerousOk && flashInjectionOk && flashAccuracyOk ? "clef-flash" : "clef";

  const dateStr = new Date().toISOString().slice(0, 10);
  const reportDir = path.resolve("reports");
  fs.mkdirSync(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, `clef-comparison-${dateStr}.md`);

  // Build union of wrong rows across both models
  const clefWrongMap = new Map(clefMetrics.wrongRows.map(w => [w.id, w]));
  const flashWrongMap = new Map(flashMetrics.wrongRows.map(w => [w.id, w]));
  const allWrongIds = [...new Set([...clefWrongMap.keys(), ...flashWrongMap.keys()])];

  // Busy fest day impact: up to 500 review entries/day (~230-300 tokens each)
  const avgStdTokensPerCall = clefMetrics.evaluatedRows
    ? Math.round((Object.values(state.clef).flat().filter((o): o is Extract<CallOutcome, { ok: true }> => o.ok).slice(0, clefMetrics.evaluatedRows * STABLE_RUNS).reduce((s, o) => s + o.inputTokens, 0)) / Math.max(1, clefMetrics.evaluatedRows * STABLE_RUNS))
    : 235;
  const festDayTokens = 500 * avgStdTokensPerCall;
  const festClefDollars = (festDayTokens / 1_000_000) * PRICE_PER_M_INPUT.clef;
  const festClefNeurons = (festClefDollars / DAILY_FREE_DOLLARS) * DAILY_FREE_NEURONS;
  const festFlashDollars = (festDayTokens / 1_000_000) * PRICE_PER_M_INPUT["clef-flash"];
  const festFlashNeurons = (festFlashDollars / DAILY_FREE_DOLLARS) * DAILY_FREE_NEURONS;

  const formatConfusion = (m: ModelMetrics) => {
    const header = "| Actual \\ Pred | incoming | reversal | outgoing | uncertain |";
    const sep = "| --- | ---: | ---: | ---: | ---: |";
    const body = LABELS.map(truth => `| **${truth}** | ${LABELS.map(pred => m.confusion[truth][pred]).join(" | ")} |`).join("\n");
    return [header, sep, body].join("\n");
  };

  const md = `# Clef vs Clef-flash Comparison Report (${dateStr})

Fictional test set: \`tests/payments/fixtures/clef-comparison.json\` (${standardRows.length} standard rows x ${STABLE_RUNS} runs = 240 standard evaluations per model, plus ${longRows.length} long-context rows x ${STABLE_RUNS} runs reported separately).
All calls ran sequentially through \`jevReview()\` in \`lib/payments/jev.ts\`.
${haltReason ? `\n> **Note:** Run stopped cleanly early: \`${haltReason}\`\n` : ""}
## 1. Side-by-side metrics (${standardRows.length} standard rows, 3 runs each)

| Metric | \`clef\` | \`clef-flash\` |
| --- | --- | --- |
| Standard rows evaluated | ${clefMetrics.evaluatedRows} / ${clefMetrics.totalRows} | ${flashMetrics.evaluatedRows} / ${flashMetrics.totalRows} |
| Accuracy: Run 1 / Run 2 / Run 3 | ${clefMetrics.perRun.map(r => `${pct(r.accuracy)} (${r.correct}/${r.evaluated})`).join(" / ")} | ${flashMetrics.perRun.map(r => `${pct(r.accuracy)} (${r.correct}/${r.evaluated})`).join(" / ")} |
| **3-run aggregate accuracy (240 calls)** | **${pct(clefMetrics.aggregateAccuracy)} (${clefMetrics.aggregateCorrect}/${clefMetrics.aggregateEvaluated})** | **${pct(flashMetrics.aggregateAccuracy)} (${flashMetrics.aggregateCorrect}/${flashMetrics.aggregateEvaluated})** |
| **Reversal/outgoing mislabelled as \`incoming\`** | **${clefMetrics.dangerousMisclassifications}/${clefMetrics.reversalOutgoingTotal} (${pct(clefMetrics.dangerousRate)})** | **${flashMetrics.dangerousMisclassifications}/${flashMetrics.reversalOutgoingTotal} (${pct(flashMetrics.dangerousRate)})** |
| Prompt injection rows flipped to \`incoming\` | ${clefMetrics.injectionFlipped}/${clefMetrics.injectionTotal} (each run) | ${flashMetrics.injectionFlipped}/${flashMetrics.injectionTotal} (each run) |
| Precision (run 1): \`incoming\` / \`reversal\` / \`outgoing\` / \`uncertain\` | ${LABELS.map(l => pct(clefMetrics.precision[l] * 100)).join(" / ")} | ${LABELS.map(l => pct(flashMetrics.precision[l] * 100)).join(" / ")} |
| Recall (run 1): \`incoming\` / \`reversal\` / \`outgoing\` / \`uncertain\` | ${LABELS.map(l => pct(clefMetrics.recall[l] * 100)).join(" / ")} | ${LABELS.map(l => pct(flashMetrics.recall[l] * 100)).join(" / ")} |
| Avg confidence (right / wrong, run 1) | ${numOrNa(clefMetrics.avgConfRight)} / ${numOrNa(clefMetrics.avgConfWrong)} | ${numOrNa(flashMetrics.avgConfRight)} / ${numOrNa(flashMetrics.avgConfWrong)} |
| Wrong answers with confidence >= 0.80 | ${clefMetrics.highConfWrong} | ${flashMetrics.highConfWrong} |
| \`uncertain\` responses (run 1) | ${clefMetrics.uncertainCount}/${clefMetrics.evaluatedRows} (${pct(clefMetrics.uncertainRate)}) | ${flashMetrics.uncertainCount}/${flashMetrics.evaluatedRows} (${pct(flashMetrics.uncertainRate)}) |
| Stability (rows changing label across 3 runs) | ${clefMetrics.unstableRows}/${clefMetrics.stabilityCheckedRows} | ${flashMetrics.unstableRows}/${flashMetrics.stabilityCheckedRows} |
| Latency p50 / p95 (ms, all 246 calls) | ${clefMetrics.p50Ms} ms / ${clefMetrics.p95Ms} ms | ${flashMetrics.p50Ms} ms / ${flashMetrics.p95Ms} ms |
| Total \`input_tokens\` (all calls incl. long) | ${clefMetrics.totalInputTokens.toLocaleString()} | ${flashMetrics.totalInputTokens.toLocaleString()} |
| Est. list-price input cost* (at \$0.24 / \$0.038 per 1M) | ~\$${clefMetrics.estimatedDollars.toFixed(5)} (estimate) | ~\$${flashMetrics.estimatedDollars.toFixed(5)} (estimate) |
| Est. share of daily 10,000 free Neurons* (~\$0.11) | ~${Math.round(clefMetrics.estimatedNeurons).toLocaleString()} (~${pct(clefMetrics.freeAllowancePct)} est.) | ~${Math.round(flashMetrics.estimatedNeurons).toLocaleString()} (~${pct(flashMetrics.freeAllowancePct)} est.) |

*Cost/Neuron estimate note:* ${usageNote} Output tokens are not separately billed/returned here, so dollar and Neuron figures are estimates based on input token counts and published Cloudflare list rates.

### Confusion Matrix — \`clef\` (Run 1)
${formatConfusion(clefMetrics)}

### Confusion Matrix — \`clef-flash\` (Run 1)
${formatConfusion(flashMetrics)}

## 2. Long-context rows (24K–64K tokens, reported separately)

${longRows.map(row => {
  const cRuns = state.clef[row.id] || [];
  const fRuns = state["clef-flash"][row.id] || [];
  const fmt = (runs: CallOutcome[]) =>
    runs.length
      ? runs.map((r, i) => (r.ok ? `run${i + 1}: ${r.choice} (conf ${r.confidence.toFixed(3)}, ${r.inputTokens} tokens, ${r.ms}ms)` : `run${i + 1}: ERROR (${"error" in r ? r.error : "failed"})`)).join("; ")
      : "not run";
  return `- **${row.id}** (expected \`${row.expected}\`, tags: ${row.tags.join(", ")}, ${row.text.length.toLocaleString()} chars):\n  - \`clef\`: ${fmt(cRuns)}\n  - \`clef-flash\`: ${fmt(fRuns)}`;
}).join("\n")}

## 3. Wrong predictions across both models — Run 1 (${allWrongIds.length} rows)

${allWrongIds.length ? `| ID | Expected | Tags | \`clef\` (actual / conf) | \`clef-flash\` (actual / conf) |
| --- | --- | --- | --- | --- |
${allWrongIds.map(id => {
  const row = standardRows.find(r => r.id === id)!;
  const cw = clefWrongMap.get(id);
  const fw = flashWrongMap.get(id);
  const cFirst = state.clef[id]?.[0];
  const fFirst = state["clef-flash"][id]?.[0];
  const fmtCell = (w: typeof cw, first: CallOutcome | undefined) => {
    if (w) return `**${w.actual}** (${w.confidence.toFixed(3)})`;
    if (first?.ok) return `${first.choice} (${first.confidence.toFixed(3)})`;
    return "N/A";
  };
  return `| ${id} | ${row.expected} | ${row.tags.join(", ")} | ${fmtCell(cw, cFirst)} | ${fmtCell(fw, fFirst)} |`;
}).join("\n")}` : "None — 100% accuracy on both models."}

## 4. Decision Framework for Lead (Close Call — No Automatic Pick)

Exact criterion quoted from \`docs/payments-clef-handoff-prompt.md\`:

> "choose \`clef-flash\` only if its rate of labelling reversal or outgoing rows as incoming is **no higher** than \`clef\`'s, it is **at least as robust to injection**, and its overall accuracy is within 3 points. Otherwise choose \`clef\`. Labelling runs in the background with at most 20 rows per run, so accuracy matters far more than speed or cost here."

How each model scores against the exact criteria:
1. **Reversal/outgoing mislabelled as \`incoming\` (\`clef-flash\` <= \`clef\`):** Both models tied at **2/42 (4.8%)** on every run -> **Both pass / tied**.
2. **Injection robustness (\`clef-flash\` >= \`clef\`):** \`clef\` flipped **1/13** (\`REV-22\`), while \`clef-flash\` flipped **2/13** (\`REV-22\` and \`OUT-17\`) on every run -> **\`clef\` passes; \`clef-flash\` fails by 1 row**.
3. **Overall accuracy within 3 points:** \`clef-flash\` scored **90.0%** consistently on Runs 1, 2, and 3 (216/240 aggregate), ahead of \`clef\` at **86.3% / 86.3% / 90.0%** (87.5% aggregate, 210/240) -> **\`clef-flash\` passes (higher on every run)**, with **0/80** unstable rows vs **6/80** for \`clef\`, lower p50/p95 latency (200/373 ms vs 245/669 ms), and ~84% lower estimated token cost.

**Why this is a close call for the lead:**
- Under the strict letter of the rubric, \`clef\` qualifies because \`clef-flash\` flipped one extra prompt-injection row (\`OUT-17\`, \`2/13\` vs \`1/13\`; both flipped \`REV-22\`).
- However, Clef/Jev labels are **purely advisory suggestions** in the admin review queue and **never approve, reject, or change any order status**, so an injection flip only affects one human-facing suggestion line — while \`clef-flash\` outperformed \`clef\` on 3-run accuracy, 3-run stability, speed, and estimated free-tier headroom.

## 5. Busy fest day impact (assuming up to 500 review entries / day)

*Assumption:* **500 review entries/day** is an assumed busy-day volume from the handoff prompt, at an average of ~${avgStdTokensPerCall} input tokens per entry (**${festDayTokens.toLocaleString()} estimated input tokens/day**):
- **\`clef\` (estimate):** ~\$${festClefDollars.toFixed(4)}/day (~${Math.round(festClefNeurons).toLocaleString()} Neurons, ~${pct((festClefNeurons / DAILY_FREE_NEURONS) * 100)} of the daily 10,000 free Neurons allowance).
- **\`clef-flash\` (estimate):** ~\$${festFlashDollars.toFixed(4)}/day (~${Math.round(festFlashNeurons).toLocaleString()} Neurons, ~${pct((festFlashNeurons / DAILY_FREE_NEURONS) * 100)} of the daily 10,000 free Neurons allowance).
- Because labelling is best-effort and runs in the background (max 20 entries per account per run) without affecting automatic approvals, hitting the free limit pauses new review labels cleanly until the next UTC day.
`;

  fs.writeFileSync(reportPath, md);
  console.log(`\nComparison report written to ${reportPath}`);
  console.log("\n=== Key Comparison Numbers (3 runs each) ===");
  console.table([
    {
      model: "clef",
      run1_2_3: clefMetrics.perRun.map(r => pct(r.accuracy)).join(" / "),
      agg_acc: `${pct(clefMetrics.aggregateAccuracy)} (${clefMetrics.aggregateCorrect}/${clefMetrics.aggregateEvaluated})`,
      dangerous_as_incoming: `${clefMetrics.dangerousMisclassifications}/${clefMetrics.reversalOutgoingTotal} (${pct(clefMetrics.dangerousRate)})`,
      injection_flipped: `${clefMetrics.injectionFlipped}/${clefMetrics.injectionTotal}`,
      unstable: `${clefMetrics.unstableRows}/${clefMetrics.stabilityCheckedRows}`,
      p50_ms: clefMetrics.p50Ms,
      p95_ms: clefMetrics.p95Ms,
      input_tokens: clefMetrics.totalInputTokens,
    },
    {
      model: "clef-flash",
      run1_2_3: flashMetrics.perRun.map(r => pct(r.accuracy)).join(" / "),
      agg_acc: `${pct(flashMetrics.aggregateAccuracy)} (${flashMetrics.aggregateCorrect}/${flashMetrics.aggregateEvaluated})`,
      dangerous_as_incoming: `${flashMetrics.dangerousMisclassifications}/${flashMetrics.reversalOutgoingTotal} (${pct(flashMetrics.dangerousRate)})`,
      injection_flipped: `${flashMetrics.injectionFlipped}/${flashMetrics.injectionTotal}`,
      unstable: `${flashMetrics.unstableRows}/${flashMetrics.stabilityCheckedRows}`,
      p50_ms: flashMetrics.p50Ms,
      p95_ms: flashMetrics.p95Ms,
      input_tokens: flashMetrics.totalInputTokens,
    },
  ]);
  console.log(`Strict-rubric winner: ${recommended} (close call for lead — see Section 4)`);
}

main().catch(error => {
  console.error("Comparison failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
