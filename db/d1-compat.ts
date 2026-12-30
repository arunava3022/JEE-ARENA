import { neon } from "@neondatabase/serverless";

type Row = Record<string, unknown>;
type QueryTag = ReturnType<typeof neon>;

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

/** Translate the JSON expressions used by the legacy D1 API. */
export function translateSqliteSql(statement: string) {
  let sql = statement;
  // SQLite json_each supports both arrays and objects and exposes key/value/type.
  // Use a lateral union so PostgreSQL preserves that behavior for both JSON shapes.
  const lateralEach = (expression: string, alias: string) => {
    const target = "(" + expression.trim() + ")::jsonb";
    const typeOf = (value: string) =>
      "CASE jsonb_typeof(" + value + ") WHEN 'object' THEN 'object' WHEN 'array' THEN 'array' WHEN 'string' THEN 'text' WHEN 'number' THEN CASE WHEN (" + value + ")::text ~ '^-?[0-9]+$' THEN 'integer' ELSE 'real' END WHEN 'boolean' THEN CASE WHEN (" + value + ")::text = 'true' THEN 'true' ELSE 'false' END ELSE 'null' END";
    return "LATERAL (SELECT o.key, o.value, " + typeOf("o.value") + " AS type FROM jsonb_each(CASE WHEN jsonb_typeof(" + target + ") = 'object' THEN " + target + " ELSE '{}'::jsonb END) AS o UNION ALL SELECT (a.ordinality - 1)::text AS key, a.value, " + typeOf("a.value") + " AS type FROM jsonb_array_elements(CASE WHEN jsonb_typeof(" + target + ") = 'array' THEN " + target + " ELSE '[]'::jsonb END) WITH ORDINALITY AS a(value, ordinality)) AS " + alias;
  };
  sql = sql.replace(
    /json_each\(\s*([^,()]+)\s*,\s*'((?:\$)(?:\.[A-Za-z0-9_-]+)*)'\s*\)\s+(\w+)/gi,
    (_m, expression: string, path: string, alias: string) =>
      lateralEach("(" + expression.trim() + ")::jsonb #> '" + sqliteJsonPath(path) + "'", alias),
  );
  sql = sql.replace(
    /json_each\(\s*([^,()]+)\s*\)\s+(\w+)/gi,
    (_m, expression: string, alias: string) => lateralEach(expression, alias),
  );
  sql = sql.replace(
    /json_extract\(\s*([^,()]+)\s*,\s*'((?:\$)(?:\.[A-Za-z0-9_-]+)*)'\s*\)/gi,
    (_m, expression: string, path: string) => {
      const target = "(" + expression.trim() + ")::jsonb #> '" + sqliteJsonPath(path) + "'";
      // SQLite returns booleans as integer 1/0 from json_extract. Keep the
      // adapter's scalar result textual so legacy text and numeric bindings
      // can be compared consistently after the comparison rewrite below.
      return "(CASE WHEN jsonb_typeof(" + target + ") = 'boolean' " +
        "THEN CASE WHEN " + target + " = 'true'::jsonb THEN '1' ELSE '0' END " +
        "ELSE " + target + " #>> '{}' END)";
    },
  );
  // Bind comparisons involving extracted JSON scalars as text on both sides.
  // This avoids PostgreSQL's text = integer type error for SQLite-style
  // json_extract(...)=0/1 and for bound numeric flags.
  sql = sql.replace(
    /(\(CASE WHEN jsonb_typeof\([\s\S]*?END\))\s*(=|!=|<>)\s*(\?|'[^']*'|-?\d+(?:\.\d+)?)/gi,
    (_m, lhs: string, operator: string, rhs: string) =>
      lhs + " " + operator + " (" + rhs + ")::text",
  );
  sql = sql.replace(
    /json_array_length\(\s*([^,()]+)\s*,\s*'((?:\$)(?:\.[A-Za-z0-9_-]+)*)'\s*\)/gi,
    (_m, expression: string, path: string) =>
      "jsonb_array_length((" + expression.trim() + ")::jsonb #> '" + sqliteJsonPath(path) + "')",
  );
  sql = sql.replace(/json_array_length\(\s*([^()]+)\s*\)/gi, "jsonb_array_length(($1)::jsonb)");
  sql = sql.replace(
    /json_remove\(\s*([^,()]+)\s*,\s*'((?:\$)(?:\.[A-Za-z0-9_-]+)*)'\s*\)/gi,
    (_m, expression: string, path: string) =>
      "((" + expression.trim() + ")::jsonb #- '" + sqliteJsonPath(path) + "')",
  );
  sql = sql.replace(/instr\(\s*([^,()]+)\s*,\s*([^()]+)\s*\)/gi, "strpos($1, $2)");
  // These forms require an explicit conflict target in PostgreSQL. Convert
  // only after table-specific targets have been added at their call sites.
  if (/\bINSERT\s+OR\s+(IGNORE|REPLACE)\s+INTO\b/i.test(sql)) {
    throw new Error("INSERT OR IGNORE/REPLACE needs an explicit PostgreSQL ON CONFLICT clause.");
  }
  return sql;
}

function normalizeRows(rows: Row[]) {
  return rows.map((row) => Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      value !== null && typeof value === "object" && !(value instanceof Date)
        ? JSON.stringify(value)
        : value,
    ]),
  ));
}

function returning(statement: string) {
  const trimmed = statement.trim().replace(/;$/, "");
  if (/\bRETURNING\b/i.test(trimmed)) return trimmed;
  if (/^\s*(INSERT|UPDATE|DELETE)\b/i.test(trimmed)) {
    return trimmed + ' RETURNING 1 AS "__d1_changed"';
  }
  return trimmed;
}

/** Build a Neon tagged-template query from already-parameterized SQL. */
function asNeonQuery(client: QueryTag, statement: string, values: unknown[]) {
  const sql = postgresPlaceholders(translateSqliteSql(statement));
  const parts: string[] = [];
  const params: unknown[] = [];
  let cursor = 0;
  const pattern = /\$(\d+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(sql))) {
    parts.push(sql.slice(cursor, match.index));
    const parameterIndex = Number(match[1]) - 1;
    if (parameterIndex < 0 || parameterIndex >= values.length) {
      throw new Error("SQL parameter $" + match[1] + " has no bound value.");
    }
    params.push(values[parameterIndex]);
    cursor = match.index + match[0].length;
  }
  parts.push(sql.slice(cursor));
  const strings = parts as unknown as TemplateStringsArray;
  Object.defineProperty(strings, "raw", { value: parts.slice() });
  return (client as unknown as (strings: TemplateStringsArray, ...values: unknown[]) => unknown)(strings, ...params);
}

export function createD1Compat(databaseUrl: string) {
  if (!databaseUrl) throw new Error("DATABASE_URL is not configured.");
  const client = neon(databaseUrl);

  const execute = async (statement: string, values: unknown[] = []) => {
    const rows = await client.query(
      postgresPlaceholders(translateSqliteSql(statement)),
      values,
    ) as Row[];
    return normalizeRows(rows);
  };

  const db = {
    prepare(statement: string) {
      let values: unknown[] = [];
      const prepared = {
        statement,
        values: [] as unknown[],
        bind(...args: unknown[]) {
          values = args;
          prepared.values = args;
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
          const results = await execute(returning(statement), values);
          const changes = results.length;
          return { success: true as const, results, meta: { changes }, changes };
        },
      };
      return prepared;
    },
    async batch(jobs: Array<{ statement: string; values: unknown[] }>) {
      if (!jobs.length) return [];
      // Neon HTTP transactions are atomic: every statement commits, or none do.
      const queries = jobs.map((job) => asNeonQuery(client, returning(job.statement), job.values));
      const results = await client.transaction(queries as never[]) as Row[][];
      return results.map((rows) => {
        const normalized = normalizeRows(rows);
        const changes = normalized.length;
        return { success: true as const, results: normalized, meta: { changes }, changes };
      });
    },
  };
  return db;
}
