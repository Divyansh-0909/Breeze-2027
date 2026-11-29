import fs from "node:fs";
import path from "node:path";

const PLACEHOLDER_MARKER = "USER:PASSWORD@HOST";

function stripQuotes(value: string) {
  return value.trim().replace(/^["']|["']$/g, "");
}

function isLocalHostname(hostname: string) {
  const lower = hostname.toLowerCase();
  return lower === "127.0.0.1" || lower === "localhost" || lower === "::1" || lower === "[::1]";
}

/** Extracts a Supabase project ref from either a pooler username (`postgres.<ref>`) or `db.<ref>.supabase.co` host. */
export function extractSupabaseProjectRef(connectionString: string | undefined): string | null {
  if (!connectionString || connectionString.includes(PLACEHOLDER_MARKER)) return null;
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    return null;
  }
  const username = decodeURIComponent(parsed.username || "");
  if (username.startsWith("postgres.")) {
    const ref = username.slice("postgres.".length).trim().toLowerCase();
    return ref && /^[a-z0-9-]+$/.test(ref) && ref !== "user" ? ref : null;
  }
  const hostMatch = /^db\.([a-z0-9-]+)\.supabase\.co$/i.exec(parsed.hostname);
  return hostMatch ? hostMatch[1].toLowerCase() : null;
}

export function parseEnvValues(content: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const raw = stripQuotes(trimmed.slice(eq + 1));
    if (key) values[key] = raw;
  }
  return values;
}

export function shouldEnforceWorkerDevGuard(
  env: Record<string, string | undefined>,
  argv: string[] = [],
) {
  return env.BREEZE_WORKER_DEV_GUARD === "yes" || argv.includes("--dev");
}

/**
 * Fails closed unless BOTH `DATABASE_URL` and `DIRECT_URL` target a local DB or a Supabase
 * project ref proven distinct from `.env.prod.local` (`PROD_DATABASE_URL` / `PROD_DIRECT_URL`).
 */
export function assertSafeDevDatabaseEnvironment(
  env: Record<string, string | undefined>,
  options: { prodEnvFilePath?: string; prodEnvContent?: string } = {},
) {
  const databaseUrl = env.DATABASE_URL?.trim();
  const directUrl = env.DIRECT_URL?.trim();
  if (!databaseUrl || databaseUrl.includes(PLACEHOLDER_MARKER)) {
    throw new Error("Refusing to run: DATABASE_URL is missing or uses placeholder values.");
  }
  if (!directUrl || directUrl.includes(PLACEHOLDER_MARKER)) {
    throw new Error("Refusing to run: DIRECT_URL is missing or uses placeholder values.");
  }

  let dbParsed: URL;
  let directParsed: URL;
  try {
    dbParsed = new URL(databaseUrl);
    directParsed = new URL(directUrl);
  } catch {
    throw new Error("Refusing to run: DATABASE_URL or DIRECT_URL is not a valid URL.");
  }

  const dbLocal = isLocalHostname(dbParsed.hostname);
  const directLocal = isLocalHostname(directParsed.hostname);
  if (dbLocal && directLocal) return;
  if (dbLocal !== directLocal) {
    throw new Error("Refusing to run: DATABASE_URL and DIRECT_URL disagree on local vs remote host.");
  }

  const dbRef = extractSupabaseProjectRef(databaseUrl);
  const directRef = extractSupabaseProjectRef(directUrl);
  if (!dbRef || !directRef) {
    throw new Error("Refusing to run: could not determine Supabase project ref from DATABASE_URL and DIRECT_URL.");
  }
  if (dbRef !== directRef) {
    throw new Error("Refusing to run: DATABASE_URL and DIRECT_URL point to different Supabase project refs.");
  }

  let prodEnv: Record<string, string> = {};
  if (options.prodEnvContent !== undefined) {
    prodEnv = parseEnvValues(options.prodEnvContent);
  } else {
    const prodPath = options.prodEnvFilePath ?? path.resolve(".env.prod.local");
    if (fs.existsSync(prodPath)) {
      prodEnv = parseEnvValues(fs.readFileSync(prodPath, "utf8"));
    }
  }

  const prodDbUrl = prodEnv.PROD_DATABASE_URL ?? env.PROD_DATABASE_URL;
  const prodDirectUrl = prodEnv.PROD_DIRECT_URL ?? env.PROD_DIRECT_URL;
  const prodCandidates = [prodDbUrl, prodDirectUrl].filter((value): value is string => Boolean(value?.trim()));
  if (!prodCandidates.length) {
    throw new Error(
      "Refusing to run: production configuration (.env.prod.local PROD_DATABASE_URL / PROD_DIRECT_URL) is missing.",
    );
  }

  const prodRefs = new Set<string>();
  for (const candidate of prodCandidates) {
    const ref = extractSupabaseProjectRef(candidate);
    if (!ref) {
      throw new Error("Refusing to run: could not determine Supabase project ref from production database URL.");
    }
    prodRefs.add(ref);
  }

  if (prodRefs.has(dbRef)) {
    throw new Error("Refusing to run: development database Supabase project ref matches production.");
  }
}
