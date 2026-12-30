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

const compatibility = await sql.transaction([
  sql`CREATE TEMP TABLE jee_arena_compat_smoke (
    id text PRIMARY KEY,
    value jsonb NOT NULL
  )`,
  sql`INSERT INTO jee_arena_compat_smoke (id, value)
      VALUES ('room', '{"people":[{"uid":"host","done":false},{"uid":"guest","done":true}]}'::jsonb)`,
  sql`SELECT
      (value #>> '{people,0,done}') = 'false' AS json_false_text,
      (value #>> '{people,1,done}') = 'true' AS json_true_text,
      jsonb_array_length(value #> '{people}') AS people_count
    FROM jee_arena_compat_smoke WHERE id = 'room'`,
  sql`UPDATE jee_arena_compat_smoke
      SET value = jsonb_set(value, '{people,0,done}', 'true'::jsonb)
      WHERE id = 'room' AND value = '{"people":[{"uid":"host","done":false},{"uid":"guest","done":true}]}'::jsonb
      RETURNING value`,
  sql`SELECT e.ordinality - 1 AS key, e.value ->> 'uid' AS uid
      FROM jee_arena_compat_smoke s,
      jsonb_array_elements(s.value -> 'people') WITH ORDINALITY AS e(value, ordinality)
      WHERE s.id = 'room' ORDER BY e.ordinality`,
  sql`DROP TABLE jee_arena_compat_smoke`,
]);
const jsonCheck = compatibility[2]?.[0];
const casCheck = compatibility[3]?.length === 1;
const eachCheck = compatibility[4]?.map((row) => row.uid).join(",") === "host,guest";
if (!jsonCheck?.json_false_text || !jsonCheck?.json_true_text ||
    Number(jsonCheck.people_count) !== 2 || !casCheck || !eachCheck) {
  throw new Error("Neon compatibility smoke test failed: JSON scalar, compare-and-swap, or json_each semantics.");
}
console.log("Neon JSON scalar, array iteration, and compare-and-swap checks passed.");

