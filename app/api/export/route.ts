import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";

// This route depends on dispatch-injected identity headers. Never authorize from
// browser-supplied mode flags, custom headers, query parameters, or request bodies.
export const dynamic = "force-dynamic";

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

// Fail closed rather than return a truncated or misleading backup. If the
// database exceeds these temporary-export bounds, use a separately reviewed
// chunked/offline export procedure.
const MAX_ROWS_PER_TABLE = 25_000;
const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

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
  const malformedPaperRows: string[] = [];

  // The application registers uploaded R2 objects as paper-image:<key> rows.
  for (const row of settings) {
    const id = typeof row.id === "string" ? row.id : "";
    if (!id.startsWith("paper-image:")) continue;
    const key = id.slice("paper-image:".length);
    if (!key) continue;
    references.set(key, {
      key,
      referencedBy: [],
      hasSettingsRecord: true,
    });
  }

  // Paper question images reference the same keys through qs[].img.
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
      // Keep the original row intact in the backup and explicitly report that
      // its image references could not be inspected.
      malformedPaperRows.push(paperId);
    }
  }

  return {
    objects: [...references.values()].sort((a, b) =>
      a.key.localeCompare(b.key),
    ),
    malformedPaperRows,
  };
}

export async function GET() {
  try {
    // getChatGPTUser reads the identity injected by the hosting dispatch layer.
    // The email digest is the same server-side owner identity check used by the
    // existing API. No client-controlled owner/mode header is consulted.
    const user = await getChatGPTUser();
    if (!user?.email || !(await isVerifiedOwner(user.email))) {
      return privateJson({ error: "Not found." }, 404);
    }

    if (!env.DB) {
      return privateJson(
        { error: "Database export is temporarily unavailable." },
        503,
      );
    }

    // One D1 batch keeps the six SELECT statements together. Every query is
    // bounded; exceeding the bound rejects the export instead of truncating it.
    const statements = TABLES.map((table) =>
      env.DB.prepare(
        'SELECT * FROM "' + table + '" LIMIT ' + (MAX_ROWS_PER_TABLE + 1),
      ),
    );
    const results = await env.DB.batch(statements);

    if (results.length !== TABLES.length) {
      throw new Error("Incomplete D1 batch result.");
    }

    const records: Record<string, unknown[]> = {};
    const counts: Record<string, number> = {};
    for (let index = 0; index < TABLES.length; index += 1) {
      const table = TABLES[index];
      const result = results[index];
      if (!result?.success || !Array.isArray(result.results)) {
        throw new Error("D1 table read failed.");
      }
      if (typeof result.meta?.rows_written === "number" && result.meta.rows_written !== 0) {
        throw new Error("Unexpected write activity in read-only export.");
      }
      if (result.results.length > MAX_ROWS_PER_TABLE) {
        return privateJson(
          {
            error:
              "Export exceeds the temporary per-table safety limit. No backup was generated; use a reviewed chunked export procedure.",
            code: "EXPORT_ROW_LIMIT_EXCEEDED",
            table,
            maxRowsPerTable: MAX_ROWS_PER_TABLE,
          },
          413,
        );
      }
      records[table] = result.results;
      counts[table] = result.results.length;
    }

    const paperRows = records.papers as Array<Record<string, unknown>>;
    const settingRows = records.arena_settings as Array<Record<string, unknown>>;
    const r2Manifest = collectR2Manifest(paperRows, settingRows);
    const exportedAt = new Date().toISOString();

    const backup = {
      format: "jee-arena-d1-backup",
      formatVersion: 1,
      complete: true,
      exportedAt,
      source: {
        provider: "Cloudflare D1",
        binding: "DB",
        databaseEngine: "SQLite",
      },
      limits: {
        maxRowsPerTable: MAX_ROWS_PER_TABLE,
        maxBackupBytes: MAX_BACKUP_BYTES,
      },
      counts,
      totalRows: Object.values(counts).reduce((sum, count) => sum + count, 0),
      records,
      storageManifest: {
        provider: "Cloudflare R2",
        binding: "BUCKET",
        note: "Object bytes are not included in this JSON export. Copy and verify these keys separately before migration. Keys without a paper-image settings row are unresolved references and must be checked.",
        objectCount: r2Manifest.objects.length,
        objects: r2Manifest.objects,
        malformedPaperRows: r2Manifest.malformedPaperRows,
      },
    };

    const json = JSON.stringify(backup);
    const byteLength = new TextEncoder().encode(json).byteLength;
    if (byteLength > MAX_BACKUP_BYTES) {
      return privateJson(
        {
          error:
            "Export exceeds the temporary backup-size safety limit. No backup was generated; use a reviewed chunked export procedure.",
          code: "EXPORT_SIZE_LIMIT_EXCEEDED",
          maxBackupBytes: MAX_BACKUP_BYTES,
        },
        413,
      );
    }

    const stamp = exportedAt.replace(/[:.]/g, "-");
    return new Response(json, {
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
    // Never log backup contents, credentials, identity headers, or tokens.
    return privateJson(
      { error: "Database export failed. No data was changed." },
      500,
    );
  }
}
