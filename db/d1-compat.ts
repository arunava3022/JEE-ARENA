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

function sqliteJsonPath(path: string) {
  if (path === "$") return "{}";
  const parts = path.replace(/^\$\.?/, "").split(".").filter(Boolean);
  if (parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) {
    throw new Error("Unsupported SQLite JSON path: " + path);
  }
  return "{" + parts.join(",") + "}";
}

/**
 * Translate the scalar SQLite JSON expressions used by the legacy API.
 * Table-valued json_each/json_tree need query-specific rewrites and are
 * intentionally rejected rather than silently generating incorrect SQL.
 */
export function translateSqliteSql(statement: string) {
  if (/\bjson_(each|tree)\s*\(/i.test(statement)) {
    throw new Error("SQLite json_each/json_tree requires an explicit PostgreSQL query rewrite.");
  }

  let sql = statement;
  // SQLite JSON scalar extraction. The supported path is a literal '$.a.b'.
  sql = sql.replace(
    /json_extract\(\s*([^,()]+)\s*,\s*'((?:\$)(?:\.[A-Za-z0-9_-]+)*)'\s*\)/gi,
    (_match, expression: string, path: string) =>
      "(" + expression.trim() + " #>> '" + sqliteJsonPath(path) + "')",
  );
  sql = sql.replace(/json_array_length\(\s*([^()]+)\s*\)/gi, "jsonb_array_length(($1)::jsonb)");
  sql = sql.replace(/json_remove\(\s*([^,()]+)\s*,\s*'((?:\$)(?:\.[A-Za-z0-9_-]+)*)'\s*\)/gi,
    (_match, expression: string, path: string) =>
      "((" + expression.trim() + ")::jsonb #- '" + sqliteJsonPath(path) + "')");
  sql = sql.replace(/instr\(\s*([^,()]+)\s*,\s*([^()]+)\s*\)/gi, "strpos($1, $2)");
  sql = sql.replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/gi, "INSERT INTO");
  sql = sql.replace(/\bINSERT\s+OR\s+REPLACE\s+INTO\b/gi, "INSERT INTO");
  return sql;
}

function addReturningForChangeCount(statement: string) {
  const trimmed = statement.trim().replace(/;$/, "");
  if (/\bRETURNING\b/i.test(trimmed)) return trimmed;
  if (/^\s*(INSERT|UPDATE|DELETE)\b/i.test(trimmed)) {
    return trimmed + ' RETURNING 1 AS "__d1_changed"';
  }
  return trimmed;
}

/**
 * Incremental D1-shaped adapter for Neon. This supports common scalar JSON
 * expressions, but is not a full SQLite-to-PostgreSQL transpiler. In
 * particular, INSERT OR IGNORE/REPLACE need conflict targets and json_each
 * plus D1 batch transactions still require explicit, query-specific rewrites.
 */
export function createD1Compat(databaseUrl: string) {
  if (!databaseUrl) throw new Error("DATABASE_URL is not configured.");
  const client = neon(databaseUrl);

  const execute = async (statement: string, values: unknown[] = []) => {
    const rows = await client.query(
      postgresPlaceholders(translateSqliteSql(statement)),
      values,
    ) as Row[];
    // The legacy D1 API stores JSON in TEXT columns and calls JSON.parse().
    // Neon decodes jsonb columns into native JS objects, so serialize those
    // values back to JSON text at this compatibility boundary.
    return rows.map((row) => Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        value !== null && typeof value === "object" && !(value instanceof Date)
          ? JSON.stringify(value)
          : value,
      ]),
    ));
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
          return { success: true as const, results, meta: { changes }, changes };
        },
      };
      return prepared;
    },
  };
  return db;
}
