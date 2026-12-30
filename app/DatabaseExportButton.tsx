"use client";

import { useState } from "react";

export default function DatabaseExportButton() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function downloadBackup() {
    if (
      !window.confirm(
        "Download a private backup containing all JEE Arena papers, student attempts, results, settings and room records? Keep this file secure.",
      )
    ) {
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/export", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        throw new Error(
          payload?.error || "Export failed. Please sign in again and retry.",
        );
      }

      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") || "";
      const filename =
        disposition.match(/filename="([^"]+)"/)?.[1] ||
        "jee-arena-d1-backup.json";
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setMessage("Backup downloaded. Store it somewhere private and secure.");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Export failed. No data was changed.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p>
        Export a read-only backup of all six database tables. Uploaded R2 files
        are listed in the manifest but must be copied separately.
      </p>
      <button className="blue" type="button" disabled={busy} onClick={downloadBackup}>
        {busy ? "Preparing backup…" : "Export Database Backup"}
      </button>
      {message && <p role="status" aria-live="polite">{message}</p>}
    </div>
  );
}
