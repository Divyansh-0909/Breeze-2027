import { test } from "node:test";
import assert from "node:assert/strict";
import { assertSafeDevDatabaseEnvironment, extractSupabaseProjectRef, shouldEnforceWorkerDevGuard } from "../../lib/payments/dev-db-guard";

test("shouldEnforceWorkerDevGuard activates only on explicit --dev flag or BREEZE_WORKER_DEV_GUARD=yes", () => {
  assert.equal(shouldEnforceWorkerDevGuard({}, ["node", "worker.ts"]), false);
  assert.equal(shouldEnforceWorkerDevGuard({}, ["node", "worker.ts", "--once"]), false);
  assert.equal(shouldEnforceWorkerDevGuard({}, ["node", "worker.ts", "--dev"]), true);
  assert.equal(shouldEnforceWorkerDevGuard({ BREEZE_WORKER_DEV_GUARD: "yes" }, ["node", "worker.ts"]), true);
});

test("extractSupabaseProjectRef reads refs from pooler usernames and direct hosts", () => {
  assert.equal(
    extractSupabaseProjectRef("postgresql://postgres.devproj1234:pass@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true"),
    "devproj1234",
  );
  assert.equal(
    extractSupabaseProjectRef("postgresql://postgres:pass@db.DevProj1234.supabase.co:5432/postgres"),
    "devproj1234",
  );
  assert.equal(extractSupabaseProjectRef("postgresql://postgres:pass@custom-host.example.com:5432/postgres"), null);
  assert.equal(extractSupabaseProjectRef("postgresql://USER:PASSWORD@HOST:5432/DBNAME"), null);
});

test("assertSafeDevDatabaseEnvironment allows localhost and distinct dev vs prod project refs", () => {
  assert.doesNotThrow(() =>
    assertSafeDevDatabaseEnvironment({
      DATABASE_URL: "postgresql://postgres:pw@127.0.0.1:54322/postgres",
      DIRECT_URL: "postgresql://postgres:pw@localhost:54322/postgres",
    }),
  );

  assert.doesNotThrow(() =>
    assertSafeDevDatabaseEnvironment(
      {
        DATABASE_URL: "postgresql://postgres.devref111:pw@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true",
        DIRECT_URL: "postgresql://postgres:pw@db.devref111.supabase.co:5432/postgres",
      },
      {
        prodEnvContent: [
          'PROD_DATABASE_URL="postgresql://postgres.prodref999:pw@aws-1-ap-northeast-2.pooler.supabase.com:6543/postgres?pgbouncer=true"',
          'PROD_DIRECT_URL="postgresql://postgres:pw@db.prodref999.supabase.co:5432/postgres"',
        ].join("\n"),
      },
    ),
  );
});

test("assertSafeDevDatabaseEnvironment fails closed on matching prod project ref, missing prod config, mismatch, or unknown host", () => {
  // Pooler vs direct hostname differs, yet Supabase project ref matches production -> must reject.
  assert.throws(
    () =>
      assertSafeDevDatabaseEnvironment(
        {
          DATABASE_URL: "postgresql://postgres.prodref999:pw@aws-1-ap-south-1.pooler.supabase.com:6543/postgres",
          DIRECT_URL: "postgresql://postgres.prodref999:pw@aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres",
        },
        {
          prodEnvContent: 'PROD_DIRECT_URL="postgresql://postgres:pw@db.prodref999.supabase.co:5432/postgres"',
        },
      ),
    /matches production/,
  );

  // Missing prod config fails closed on remote URLs.
  assert.throws(
    () =>
      assertSafeDevDatabaseEnvironment(
        {
          DATABASE_URL: "postgresql://postgres.devref111:pw@aws-1-ap-south-1.pooler.supabase.com:6543/postgres",
          DIRECT_URL: "postgresql://postgres:pw@db.devref111.supabase.co:5432/postgres",
        },
        { prodEnvContent: "" },
      ),
    /production configuration.*missing/,
  );

  // Missing project ref fails closed.
  assert.throws(
    () =>
      assertSafeDevDatabaseEnvironment(
        {
          DATABASE_URL: "postgresql://postgres:pw@db.devref111.supabase.co:6543/postgres",
          DIRECT_URL: "postgresql://postgres:pw@pooler.custom.invalid:5432/postgres",
        },
        { prodEnvContent: 'PROD_DIRECT_URL="postgresql://postgres:pw@db.prodref999.supabase.co:5432/postgres"' },
      ),
    /could not determine Supabase project ref/,
  );

  // DATABASE_URL and DIRECT_URL pointing to different project refs fails closed.
  assert.throws(
    () =>
      assertSafeDevDatabaseEnvironment(
        {
          DATABASE_URL: "postgresql://postgres.devref111:pw@aws-1-ap-south-1.pooler.supabase.com:6543/postgres",
          DIRECT_URL: "postgresql://postgres:pw@db.otherref222.supabase.co:5432/postgres",
        },
        { prodEnvContent: 'PROD_DIRECT_URL="postgresql://postgres:pw@db.prodref999.supabase.co:5432/postgres"' },
      ),
    /different Supabase project refs/,
  );

  // Mixing local and remote fails closed.
  assert.throws(
    () =>
      assertSafeDevDatabaseEnvironment({
        DATABASE_URL: "postgresql://postgres:pw@127.0.0.1:54322/postgres",
        DIRECT_URL: "postgresql://postgres:pw@db.devref111.supabase.co:5432/postgres",
      }),
    /disagree on local vs remote/,
  );
});
