import { neon } from "@neondatabase/serverless";

/**
 * Create a request-scoped Neon HTTP SQL client for Cloudflare Workers.
 * Pass DATABASE_URL from a Worker secret; never hard-code it or expose it
 * to browser/client components.
 */
export function getNeonSql(databaseUrl: string) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured for this Worker.");
  }
  return neon(databaseUrl);
}
