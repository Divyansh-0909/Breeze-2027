import { test } from "node:test";
import assert from "node:assert/strict";
import { jevConfigMessage, jevConfigured, jevProviderModel, jevReview } from "../../lib/payments/jev";

const KEYS = [
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_API_TOKEN",
  "CLOUDFLARE_CLEF_MODEL",
  "AI_GATEWAY_API_KEY",
  "AI_GATEWAY_JEV_MODEL",
  "TYPESAFE_API_KEY",
  "TYPESAFE_MODEL",
] as const;

async function withEnv(run: () => Promise<void>) {
  const prior = Object.fromEntries(KEYS.map(key => [key, process.env[key]]));
  const priorFetch = global.fetch;
  try {
    for (const key of KEYS) delete process.env[key];
    await run();
  } finally {
    global.fetch = priorFetch;
    for (const key of KEYS) {
      if (prior[key] === undefined) delete process.env[key];
      else process.env[key] = prior[key];
    }
  }
}

function fakeProvider(expectedUrl: string, expectedModel: string, expectedKey: string, wrapped = false) {
  return async (url: string | URL | Request, options?: RequestInit) => {
    assert.equal(url, expectedUrl);
    assert.equal((options?.headers as Record<string, string>).Authorization, `Bearer ${expectedKey}`);
    const body = JSON.parse(String(options?.body));
    assert.equal(body.model, expectedModel);
    assert.equal(body.questions.entryKind.type, "choice");
    assert.ok(body.state.untrustedStatementText);
    const payload = { model: expectedModel, answers: { entryKind: { choice: "incoming", confidence: 0.9 } }, usage: { input_tokens: 100 } };
    return new Response(JSON.stringify(wrapped ? { success: true, errors: [], result: payload } : payload));
  };
}

test("AI review is optional when nothing is configured", async () => withEnv(async () => {
  assert.equal(jevConfigured(), false);
  assert.equal(jevProviderModel(), null);
  assert.equal((await jevReview("UPI credit")).enabled, false);
}));

test("Cloudflare Clef is used first with the right URL, model field, and Authorization header", async () => withEnv(async () => {
  process.env.CLOUDFLARE_ACCOUNT_ID = "acct-test-only";
  process.env.CLOUDFLARE_API_TOKEN = "cf-token-test-only";
  process.env.TYPESAFE_API_KEY = "direct-test-only";
  process.env.AI_GATEWAY_API_KEY = "gateway-test-only";
  global.fetch = fakeProvider(
    "https://api.cloudflare.com/client/v4/accounts/acct-test-only/ai/run/@cf/cloudflare/clef",
    "clef",
    "cf-token-test-only",
    true,
  ) as typeof fetch;
  assert.equal(jevConfigured(), true);
  assert.equal(jevProviderModel(), "cloudflare:clef");
  const result = await jevReview("UPI credit");
  assert.equal(result.enabled, true);
  assert.equal(result.classification, "incoming");
  assert.equal(result.confidence, 0.9);
  assert.equal(result.inputTokens, 100);
  assert.equal(result.provider, "cloudflare");
  assert.equal(result.model, "clef");
  assert.equal(result.providerModel, "cloudflare:clef");
  assert.equal("approved" in result, false);
}));

test("CLOUDFLARE_CLEF_MODEL selects clef-flash and supports unwrapped responses", async () => withEnv(async () => {
  process.env.CLOUDFLARE_ACCOUNT_ID = "acct-test-only";
  process.env.CLOUDFLARE_API_TOKEN = "cf-token-test-only";
  process.env.CLOUDFLARE_CLEF_MODEL = "clef-flash";
  global.fetch = fakeProvider(
    "https://api.cloudflare.com/client/v4/accounts/acct-test-only/ai/run/@cf/cloudflare/clef-flash",
    "clef-flash",
    "cf-token-test-only",
    false,
  ) as typeof fetch;
  assert.equal(jevProviderModel(), "cloudflare:clef-flash");
  const result = await jevReview("UPI credit");
  assert.equal(result.enabled, true);
  assert.equal(result.classification, "incoming");
  assert.equal(result.providerModel, "cloudflare:clef-flash");
}));

test("Invalid CLOUDFLARE_CLEF_MODEL returns not configured without throwing", async () => withEnv(async () => {
  process.env.CLOUDFLARE_ACCOUNT_ID = "acct-test-only";
  process.env.CLOUDFLARE_API_TOKEN = "cf-token-test-only";
  process.env.CLOUDFLARE_CLEF_MODEL = "clef-ultra-invalid";
  assert.equal(jevConfigured(), false);
  assert.equal(jevProviderModel(), null);
  assert.match(jevConfigMessage() || "", /not configured.*CLOUDFLARE_CLEF_MODEL/i);
  const review = await jevReview("UPI credit");
  assert.equal(review.enabled, false);
  assert.match(review.message, /not configured.*CLOUDFLARE_CLEF_MODEL/i);
  assert.equal(review.message.includes("acct-test-only"), false);
  assert.equal(review.message.includes("cf-token-test-only"), false);
}));

test("Provider fallback order: Cloudflare -> direct TypeSafe -> Vercel Gateway", async () => withEnv(async () => {
  // Missing Cloudflare token falls through to direct TypeSafe ahead of Vercel Gateway.
  process.env.CLOUDFLARE_ACCOUNT_ID = "acct-test-only";
  process.env.TYPESAFE_API_KEY = "direct-test-only";
  process.env.AI_GATEWAY_API_KEY = "gateway-test-only";
  global.fetch = fakeProvider("https://api.typesafe.ai/v1/systemone", "jev-latest", "direct-test-only") as typeof fetch;
  assert.equal(jevProviderModel(), "typesafe:jev-latest");
  assert.equal((await jevReview("UPI credit")).providerModel, "typesafe:jev-latest");

  // Without TypeSafe, falls through to Vercel AI Gateway last.
  delete process.env.TYPESAFE_API_KEY;
  global.fetch = fakeProvider("https://ai-gateway.vercel.sh/typesafe/v1/systemone", "typesafe-ai/jev", "gateway-test-only") as typeof fetch;
  assert.equal(jevProviderModel(), "vercel-gateway:typesafe-ai/jev");
  assert.equal((await jevReview("UPI credit")).providerModel, "vercel-gateway:typesafe-ai/jev");
}));

test("Cloudflare 401, 429/daily-limit, and 5xx errors are clear without leaking secrets", async () => withEnv(async () => {
  process.env.CLOUDFLARE_ACCOUNT_ID = "acct-secret-id";
  process.env.CLOUDFLARE_API_TOKEN = "cf-secret-token";

  global.fetch = (async () => new Response(JSON.stringify({ success: false, errors: [{ code: 10000, message: "Authentication error for acct-secret-id" }] }), { status: 401 })) as typeof fetch;
  await assert.rejects(jevReview("UPI credit"), (error: Error) =>
    error.message === "Clef request failed (401, code 10000)." &&
    !error.message.includes("acct-secret-id") &&
    !error.message.includes("cf-secret-token"),
  );

  global.fetch = (async () => new Response(JSON.stringify({ success: false, errors: [{ code: 3040, message: "Daily free Neuron limit reached" }] }), { status: 429 })) as typeof fetch;
  await assert.rejects(jevReview("UPI credit"), (error: Error) =>
    error.message.includes("429") &&
    error.message.includes("code 3040") &&
    error.message.includes("daily_limit") &&
    !error.message.includes("cf-secret-token"),
  );

  global.fetch = (async () => new Response("upstream down", { status: 503 })) as typeof fetch;
  await assert.rejects(jevReview("UPI credit"), (error: Error) =>
    error.message === "Clef request failed (503, upstream_error)." &&
    !error.message.includes("acct-secret-id") &&
    !error.message.includes("cf-secret-token"),
  );
}));

test("Gateway errors report their type without leaking the key", async () => withEnv(async () => {
  process.env.AI_GATEWAY_API_KEY = "gateway-test-only";
  global.fetch = (async () => new Response(JSON.stringify({ error: { message: "Insufficient credits", type: "insufficient_funds" } }), { status: 402 })) as typeof fetch;
  await assert.rejects(jevReview("UPI credit"), (error: Error) => error.message === "Jev request failed (402, insufficient_funds)." && !error.message.includes("gateway-test-only"));
}));
