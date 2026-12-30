# Neon migration groundwork

Target: Cloudflare Worker + Neon PostgreSQL (HTTP driver).

## Completed groundwork
- Added `@neondatabase/serverless` dependency.
- Added `db/neon.ts`, a server-only request-scoped Neon client factory.
- Added `db/neon-schema.sql`, an idempotent empty PostgreSQL schema matching the six Neon tables.

## Still required before deployment
- Rewrite `app/api/route.ts` and `app/api/pyq.mjs`: they currently call D1's `env.DB.prepare/bind/first/all/run/batch` and use SQLite-only SQL (`json_extract`, `json_each`, `insert or replace`, `insert or ignore`).
- Add the `DATABASE_URL` Worker secret in Cloudflare.
- Run the schema against the intended Neon branch.
- Build and test all teacher/student flows before deploying.

Do not switch production traffic to this branch yet. The API is not migrated merely by adding the driver.
