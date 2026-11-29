# Production Rollout Plan — Breeze 2027 Payments & Cloudflare Clef (2026-11-29)

> **Status:** Drafted for review. **Do NOT run any command below without explicit approval.**
> Recommended maintenance window: **02:00–05:00 IST** (off-peak / pre-launch quiet hours).

---

## Context Note (Shared Pre-Launch Supabase Database)

During this session, the pre-launch Supabase project (`aws-1-ap-northeast-2.pooler.supabase.com`) was explicitly approved for dev/testing, with `EMAIL_HOST` and `EMAIL_USERNAME` commented out in `.env` and `.env.local` so no emails can be sent.

Because of that:
- Migrations `20260111104712_add_multiday_and_pair_pricing` (baselined), `20261007160000_order_payment_reconciliation`, `20261120152500_contact_submissions`, `20261127120000_bank_credit_jev_label`, and `20261128220357_bank_credit_label_model` are **already applied** on this database.
- Pending migration not yet applied: `20261129000000_fix_duplicate_registration_trigger_uuid_cast` (fixes `ce.id::text = any(new_event_ids)` in `prevent_duplicate_event_registration()`).
- If applying to a separate untouched production database instead, follow all baselining and migration steps in Sections 2–3 below. If launching on this same Supabase project, run cleanup (Section 7) and apply only the pending trigger migration.

---

## 1. Backup Outside the Repository (Real Customer Data Safety)

Save a custom-format PostgreSQL dump outside the Git repository, verify its table of contents, and keep it private:

```bash
mkdir -p "$HOME/breeze-backups"
chmod 700 "$HOME/breeze-backups"

( set -a; . ./.env.prod.local; set +a
  pg_dump --format=custom --no-owner --file="$HOME/breeze-backups/breeze-prod-$(date +%Y%m%d-%H%M).dump" "$PROD_DIRECT_URL" )

pg_restore --list "$HOME/breeze-backups/"breeze-prod-*.dump | head -n 30
```

> **Note:** On the machine used for testing, `pg_dump`/`psql` were not installed locally. Install PostgreSQL client tools (`brew install libpq` on macOS) or take an on-demand Supabase backup before running production database changes.

---

## 2. Check Migration Status & Baseline Legacy Schema (Only If Targeting an Unbaselined DB)

Check current migration status read-only:

```bash
( set -a; . ./.env.prod.local; set +a
  DATABASE_URL="$PROD_DIRECT_URL" DIRECT_URL="$PROD_DIRECT_URL" npx prisma migrate status )

mkdir -p tmp
( set -a; . ./.env.prod.local; set +a
  npx prisma migrate diff --from-url "$PROD_DIRECT_URL" --to-schema-datamodel prisma/schema.prisma --script ) > tmp/prod-drift.sql
```

Inspect `tmp/prod-drift.sql` carefully. **Only** if `migrate status` reports `20260111104712_add_multiday_and_pair_pricing` (and `20261120152500_contact_submissions` if `ContactSubmission` was created manually) as unapplied while `tmp/prod-drift.sql` confirms their tables already exist, baseline **only** those already-present migrations:

```bash
# Example only if 20260111104712_add_multiday_and_pair_pricing tables already exist:
( set -a; . ./.env.prod.local; set +a
  DATABASE_URL="$PROD_DIRECT_URL" DIRECT_URL="$PROD_DIRECT_URL" \
    npx prisma migrate resolve --applied 20260111104712_add_multiday_and_pair_pricing )
```

---

## 3. Apply Additive Migrations & Verify Schema

Apply remaining migrations (`20261007160000_order_payment_reconciliation`, `20261120152500_contact_submissions`, `20261127120000_bank_credit_jev_label`, `20261128220357_bank_credit_label_model`, and `20261129000000_fix_duplicate_registration_trigger_uuid_cast`):

```bash
( set -a; . ./.env.prod.local; set +a
  DATABASE_URL="$PROD_DIRECT_URL" DIRECT_URL="$PROD_DIRECT_URL" npx prisma migrate deploy
  DATABASE_URL="$PROD_DIRECT_URL" DIRECT_URL="$PROD_DIRECT_URL" npx prisma migrate status
  psql "$PROD_DIRECT_URL" -c '\d "BankCredit"'
  psql "$PROD_DIRECT_URL" -c '\df+ prevent_duplicate_event_registration' )
```

Expected:
- `Database schema is up to date!`
- `"BankCredit"` includes nullable `"jevLabel"`, `"jevConfidence"`, `"jevModel"`, `"jevCheckedAt"`.
- `prevent_duplicate_event_registration()` shows `ce.id::text = any(new_event_ids)`.

---

## 4. Configure Vercel Production Environment Variables & Background Worker

Link to the Breeze project, inspect existing production env vars, and enter Cloudflare credentials interactively at the prompt (never pass secrets as CLI arguments):

```bash
vercel link
vercel env ls production

vercel env add CLOUDFLARE_ACCOUNT_ID production
vercel env add CLOUDFLARE_API_TOKEN production
vercel env add CLOUDFLARE_CLEF_MODEL production   # Lead choice: clef or clef-flash
```

Notes:
- See `reports/clef-comparison-2026-11-28.md` for the `clef` vs `clef-flash` trade-off analysis for the lead before setting `CLOUDFLARE_CLEF_MODEL`.
- Verify `EMAIL_HOST`, `EMAIL_USERNAME`, `EMAIL_PASSWORD`, `EMAIL_FROM`, `DATABASE_URL` (`?pgbouncer=true`), and `DIRECT_URL` remain properly configured in Vercel `production`.

### Background Payment Worker (`scripts/payments/worker.ts`) — Open Question

- **Open question for lead:** Is `scripts/payments/worker.ts` already running in production (either continuously via `npm run payments:worker` or on a schedule via `npm run payments:worker -- --once`), and if not, where/how should it be started?
- Statement imports from the admin UI run matching synchronously in batches, **but** late customer `"I've paid"` reports, resumption after closing the admin tab, background Clef review labelling, and draining queued `PaymentEmail` confirmations require the worker (or manual admin **Recheck** / **Send queued emails** clicks):
  - Long-running process option: `npm run payments:worker` (polls every 30 s) on a stateful server/container with production env vars loaded.
  - Scheduled job option: `npm run payments:worker -- --once` on a cron schedule (e.g. every 1–5 minutes).
- **Pre-deploy check:** Confirm with the lead whether a worker process/cron already exists, verify its runtime environment has `CLOUDFLARE_*` and `EMAIL_*` set, and restart/redeploy it alongside the app release so it picks up the new Clef provider code.

---

## 5. Merge, Deploy, and Verify Production

1. Commit approved changes on `payments/jev-vercel-gateway`, merge `payments/jev-vercel-gateway` into `main` (via PR or local fast-forward/merge), and push `main` to trigger Vercel production deployment (or run `vercel --prod`).
2. Post-deploy read-only HTTP checks (replace `<PROD_ORIGIN>` with the live domain):

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://<PROD_ORIGIN>/payments/preview          # expect 200
curl -s -o /dev/null -w "%{http_code}\n" https://<PROD_ORIGIN>/payments/admin-preview    # expect 200
curl -s -o /dev/null -w "%{http_code}\n" https://<PROD_ORIGIN>/api/breeze-admin/payments # expect 401/403 (auth required)
```

3. Run a controlled real UPI end-to-end payment test (`PaymentAccount` -> **Confirm note test** only after verifying complete `BZ27...` order codes appear in bank export) as a separate launch checklist item.

---

## 6. Rollback Plan

### Disable Cloudflare Clef immediately (zero DB downtime)
Remove the Cloudflare variables in Vercel and redeploy; exact deterministic payment matching (`exactPaymentMatch`) continues working normally without AI labels:

```bash
vercel env rm CLOUDFLARE_ACCOUNT_ID production
vercel env rm CLOUDFLARE_API_TOKEN production
vercel env rm CLOUDFLARE_CLEF_MODEL production
vercel --prod
```

### Restore Database from Backup (only if a DB change must be reverted)

```bash
( set -a; . ./.env.prod.local; set +a
  pg_restore --clean --if-exists --no-owner --dbname="$PROD_DIRECT_URL" "$HOME/breeze-backups/<backup-file>.dump" )
```

---

## 7. Pre-Launch Cleanup for Shared Test Database (Only Run After Approval)

The following test-only items were created during Part 2–5 verification and are tracked for cleanup:
- Supabase Auth user `c59bbe7a-dcf0-4664-85b9-489b511dd41f` and matching `Roles` row (`club_name = 'BREEZE'`, `@example.test` email).
- No `@example.test` payment orders, accounts, statements, credits, or emails remain in the database (`PaymentEmail` has 0 rows; `PaymentAccount` has 0 rows).
- Local ignored folder `backups/` (contains `*.json` exports, `clef-comparison-cache.json`, and `env.local.bak`) — keep until production rollout is verified, then remove or move `env.local.bak` / restore `.env.local` if local email sending is ever re-enabled.
