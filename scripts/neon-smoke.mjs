import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL secret is required for Neon smoke test.");

const sql = neon(url);
const connectivity = await sql`select 1::int as ok`;
if (Number(connectivity[0]?.ok) !== 1) throw new Error("Neon SELECT 1 failed.");

const required = ["papers", "arena_settings", "attempts", "owner", "practice", "rooms"];
const rows = await sql`
  select table_name
  from information_schema.tables
  where table_schema = 'public'
    and table_name = any(${required})
`;
const found = new Set(rows.map((row) => row.table_name));
const missing = required.filter((name) => !found.has(name));
if (missing.length) throw new Error("Missing Neon tables: " + missing.join(", "));

console.log("Neon connectivity OK; required tables present:", required.join(", "));
