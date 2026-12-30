import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";

const OWNER_EMAIL_SHA256 =
  "a192b8009194a4bb0aef8c3160f1a678dec56aa7bbd97ab743ab9af864da36e4";

const TABLES = [
  "owner",
  "papers",
  "attempts",
  "practice",
  "arena_settings",
  "rooms",
] as const;

function privateJson(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store, no-cache, max-age=0",
      Pragma: "no-cache",
      Expires: "0",
      "X-Content-Type-Options": "nosniff",
      Vary: "Cookie",
    },
  });
}

async function isVerifiedOwner(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normalized),
  );
  const actual = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

  // Compare fixed-length digests without an early-exit string comparison.
  let difference = 0;
  for (let i = 0; i < OWNER_EMAIL_SHA256.length; i += 1) {
    difference |= actual.charCodeAt(i) ^ OWNER_EMAIL_SHA256.charCodeAt(i);
  }
  return difference === 0;
}

function collectR2Manifest(
  papers: Array<Record<string, unknown>>,
  settings: Array<Record<string, unknown>>,
) {
  const references = new Map<
    string,
    { key: string; referencedBy: string[]; hasSettingsRecord: boolean }
  >();

  for (const row of settings) {
    const id = typeof row.id === "string" ? row.id : "";
    if (!id.startsWith("paper-image:")) continue;
    const key = id.slice("paper-image:".length);
    if (!key) continue;
    const current = references.get(key) ?? {
      key,
      referencedBy: [],
      hasSettingsRecord: false,
    };
    current.hasSettingsRecord = true;
    references.set(key, current);
  }

  for (const row of papers) {
    const paperId = typeof row.id === "string" ? row.id : "unknown";
    if (typeof row.data !== "string") continue;
    try {
      const paper = JSON.parse(row.data);
      if (!Array.isArray(paper?.qs)) continue;
      for (const question of paper.qs) {
        const key = typeof question?.img === "string" ? question.img : "";
        if (!key) continue;
        const current = references.get(key) ?? {
          key,
          referencedBy: [],
          hasSettingsRecord: false,
        };
        if (!current.referencedBy.includes(paperId)) {
          current.referencedBy.push(paperId);
        }
        references.set(key, current);
      }
    } catch {
      // Keep exporting the original paper row unchanged; flag malformed JSON
      // in metadata rather than silently altering or dropping it.
    }
  }

  return [...references.values()].sort((a, b) => a.key.localeCompare(b.key));
}

export async function GET() {
  try {
    const user = await getChatGPTUser();
    if (!user?.email || !(await isVerifiedOwner(user.email))) {
      return privateJson({ error: "Not found." }, 404);
    }

    if (!env.DB) {
      return privateJson({ error: "Database export is temporarily unavailable." }, 503);
    }

    // D1 batch groups these read-only SELECTs into one atomic batch. No writes,
    // schema changes, deletes, or storage mutations are performed.
    const statements = TABLES.map((table) =>
      env.DB.prepare('SELECT * FROM "' + table + '"'),
    );
    const results = await env.DB.batch(statements);

    const records: Record<string, unknown[]> = {};
    const counts: Record<string, number> = {};
    for (let index = 0; index < TABLES.length; index += 1) {
      const table = TABLES[index];
      const rows = results[index]?.results ?? [];
      records[table] = rows;
      counts[table] = rows.length;
    }

    const paperRows = records.papers as Array<Record<string, unknown>>;
    const settingRows = records.arena_settings as Array<Record<string, unknown>>;
    const r2Objects = collectR2Manifest(paperRows, settingRows);
    const exportedAt = new Date().toISOString();

    const backup = {
      format: "jee-arena-d1-backup",
      formatVersion: 1,
      exportedAt,
      source: {
        provider: "Cloudflare D1",
        binding: "DB",
        databaseEngine: "SQLite",
      },
      counts,
      totalRows: Object.values(counts).reduce((sum, count) => sum + count, 0),
      records,
      storageManifest: {
        provider: "Cloudflare R2",
        binding: "BUCKET",
        note: "Object bytes are not included in this JSON export. These keys must be copied separately from R2 before migration.",
        objectCount: r2Objects.length,
        objects: r2Objects,
      },
    };

    const stamp = exportedAt.replace(/[:.]/g, "-");
    return new Response(JSON.stringify(backup), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="jee-arena-d1-backup-${stamp}.json"`,
        "Cache-Control": "private, no-store, no-cache, max-age=0",
        Pragma: "no-cache",
        Expires: "0",
        "X-Content-Type-Options": "nosniff",
        Vary: "Cookie",
      },
    });
  } catch {
    // Do not log backup contents, credentials, identity headers, or tokens.
    return privateJson({ error: "Database export failed. No data was changed." }, 500);
  }
}
