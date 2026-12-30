import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL secret is required for Neon smoke test.");

const sql = neon(url);
const connectivity = await sql`select 1::int as ok`;
if (Number(connectivity[0]?.ok) !== 1) throw new Error("Neon SELECT 1 failed.");

const expected = {
  papers: { id: "text", data: "jsonb", live: "integer" },
  arena_settings: { id: "text", value: "jsonb" },
  attempts: { id: "text", pid: "text", uid: "text", answers: "jsonb", score: "integer" },
  owner: { id: "bigint", uid: "text" },
  practice: { id: "text", pid: "text", uid: "text", answers: "jsonb", score: "integer" },
  rooms: { code: "text", pid: "text", host: "text", guest: "text", items: "jsonb" },
};

const rows = await sql`
  select table_name, column_name, data_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = any(${Object.keys(expected)})
`;
const actual = new Map(rows.map((row) => [row.table_name + "." + row.column_name, row.data_type]));
const missing = [];
for (const [table, columns] of Object.entries(expected)) {
  for (const [column, type] of Object.entries(columns)) {
    const got = actual.get(table + "." + column);
    if (!got) missing.push(table + "." + column + " (missing)");
    else if (got !== type) missing.push(table + "." + column + " (expected " + type + ", got " + got + ")");
  }
}
if (missing.length) throw new Error("Neon schema mismatch: " + missing.join(", "));

console.log("Neon connectivity and JEE Arena schema checks passed.");
