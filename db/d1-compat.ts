import { neon } from "@neondatabase/serverless";

type Row = Record<string, unknown>;

function postgresPlaceholders(statement: string) {
  let index = 0;
  let out = "";
  let quote: "'" | '"' | "`" | null = null;
  for (let i = 0; i < statement.length; i++) {
    const ch = statement[i];
    if (quote) {
      out += ch;
      if (ch === quote && statement[i - 1] !== "\\") quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      out += ch;
    } else if (ch === "?") {
      out += "$" + (++index);
    } else {
      out += ch;
    }
  }
  return out;
}

function addReturningForChangeCount(statement: string) {
  const trimmed = statement.trim().replace(/;$/, "");
  if (/\\bRETURNING\\b/i.test(trimmed)) return trimmed;
  if (/^\\s*(INSERT|UPDATE|DELETE)\\b/i.test(trimmed)) {
    return trimmed + " RETURNING 1 AS \"__d1_changed\"";
  }
  return trimmed;
}

/**
 * Incremental D1-shaped adapter for Neon.
 *
 * Supports positional ? parameters and the prepare/bind/first/all/run
 * interface. run() appends RETURNING so callers can inspect affected-row
 * counts in the D1-compatible meta.changes field.
 *
 * This is deliberately not advertised as a complete SQLite translator:
 * SQLite JSON table functions, INSERT OR REPLACE/IGNORE, and D1 batch
 * transactions still require explicit PostgreSQL rewrites.
 */
export function createD1Compat(databaseUrl: string) {
  if (!databaseUrl) throw new Error("DATABASE_URL is not configured.");
  const client = neon(databaseUrl);

  const execute = async (statement: string, values: unknown[] = []) => {
    return client.query(postgresPlaceholders(statement), values) as Promise<Row[]>;
  };

  const db = {
    prepare(statement: string) {
      let values: unknown[] = [];
      const prepared = {
        bind(...args: unknown[]) {
          values = args;
          return prepared;
        },
        async first<T = Row>(column?: string): Promise<T | null> {
          const rows = await execute(statement, values);
          if (!rows.length) return null;
          if (column) return (rows[0][column] as T) ?? null;
          return rows[0] as T;
        },
        async all<T = Row>() {
          const results = await execute(statement, values);
          return { success: true as const, results: results as T[], meta: { changes: 0 } };
        },
        async run() {
          const results = await execute(addReturningForChangeCount(statement), values);
          const changes = results.length;
          return {
            success: true as const,
            results,
            meta: { changes },
            changes,
          };
        },
      };
      return prepared;
    },
  };

  return db;
}
