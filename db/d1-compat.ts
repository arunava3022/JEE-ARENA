import { neon } from "@neondatabase/serverless";

type Row = Record<string, unknown>;
type NeonClient = ReturnType<typeof neon>;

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

/**
 * Small D1-shaped adapter for incremental migration.
 *
 * It preserves the common prepare/bind/first/all/run call pattern and the
 * result shape used by the existing API. It does NOT translate SQLite-only
 * SQL functions (json_extract/json_each/json_remove, INSERT OR REPLACE, etc.)
 * or provide D1 batch transaction semantics. Those statements must be
 * rewritten explicitly before the application can be considered migrated.
 */
export function createD1Compat(databaseUrl: string) {
  if (!databaseUrl) throw new Error("DATABASE_URL is not configured.");
  const client = neon(databaseUrl);

  const execute = async (statement: string, values: unknown[] = []) => {
    const query = postgresPlaceholders(statement);
    return client.query(query, values) as Promise<Row[]>;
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
          const results = await execute(statement, values);
          return {
            success: true as const,
            results,
            meta: { changes: results.length },
          };
        },
      };
      return prepared;
    },
  };

  return db;
}
