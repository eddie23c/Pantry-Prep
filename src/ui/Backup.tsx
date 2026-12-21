// Backup and restore screens: the card (in Prepare, or Settings once it exists) and the gentle
// reminder on the Dashboard. The logic is in ../backup.ts.
import { useState } from "react";
import type { AppState } from "../calc";
import { backupDue, backupName, markBackedUp, mergeBackup, readBackup, replaceWithBackup, snoozeBackup, toBackupText, type BackupFile } from "../backup";
import { formatDate, todayIso } from "../dates";
import { plural } from "./common";
import { keepFile } from "./files";
import { useApp } from "./appState";

/** Saves a backup file and records it. Returns whether it saved and the message to show. */
function useSaveBackup() {
  const { state, update } = useApp();
  return async (): Promise<{ ok: boolean; msg: string }> => {
    const today = todayIso(), name = backupName(today);
    try {
      if (!(await keepFile(name, toBackupText(state), "application/json"))) return { ok: false, msg: "Backup cancelled." };
    } catch {
      return { ok: false, msg: "The backup could not be saved here." };
    }
    update((s) => markBackedUp(s, today));
    return { ok: true, msg: `Backup saved as ${name}. Keep it somewhere other than this phone, such as email or cloud storage.` };
  };
}

function lastBackupLine(s: AppState): string {
  if (!s.backedUp) return "Not backed up on this phone yet.";
  return `Last backup ${formatDate(s.backedUp)}.`;
}

export function BackupCard() {
  const { state, replace, toast } = useApp();
  const save = useSaveBackup();
  const [status, setStatus] = useState("");
  const [file, setFile] = useState<BackupFile | null>(null);

  const restore = (mode: "merge" | "replace") => {
    if (!file) return;
    const before = state;
    let msg: string;
    if (mode === "merge") {
      const r = mergeBackup(state, file.state);
      replace(r.state);
      msg = r.added ? `Added ${plural(r.added, "item", "items")} from your backup` : "Everything in that backup is already here";
    } else {
      replace(replaceWithBackup(state, file.state));
      msg = "Store restored from backup";
    }
    setFile(null);
    setStatus("");
    toast(msg, { label: "Undo", run: () => replace(before) });
  };

  const mine = state.example ? 0 : state.items.length;
  return (
    <div className="card" id="backup-card">
      <div className="card-head"><h2>Back up your store</h2></div>
      <p className="small muted">Your store is kept only on this phone. If it's lost or replaced, a backup file brings everything back: food, dates, household, kit and settings. Save one now and then, and keep it somewhere safe such as email or cloud storage.</p>
      <p className="small" id="backup-last">{lastBackupLine(state)}</p>
      <button className="btn primary block" onClick={async () => setStatus((await save()).msg)}>Save a backup file</button>
      {file ? (
        <div className="banner restore-ask" role="group" aria-label="Restore this backup">
          <b>Backup{file.savedOn ? ` from ${formatDate(file.savedOn)}` : ""}: {plural(file.state.items.length, "item", "items")}</b>
          <span className="small">
            {mine
              ? `This phone has ${plural(mine, "item", "items")}. Add the backup to them, or replace this phone's store with the backup.`
              : "This phone's store is empty, so the backup will be added as it is."}
          </span>
          <div className="acts">
            <button className="btn primary" onClick={() => restore("merge")}>{mine ? "Add to my store" : "Restore"}</button>
            {mine > 0 && <button className="btn danger" onClick={() => restore("replace")}>Replace my store</button>}
            <button className="btn" onClick={() => setFile(null)}>Cancel</button>
          </div>
        </div>
      ) : (
        <label className="btn block file-btn" htmlFor="restore-input">Restore from a backup file
          <input type="file" id="restore-input" accept="application/json,.json" onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            const read = f.size < 5_000_000 ? readBackup(await f.text()) : null;
            if (!read) { setStatus("That file is not a Pantry Prep backup."); return; }
            setStatus("");
            setFile(read);
          }} />
        </label>
      )}
      <p className="status" aria-live="polite">{status}</p>
    </div>
  );
}

/** The gentle reminder on the Dashboard. Shows only when a backup would help. */
export function BackupNudge() {
  const { state, update, toast } = useApp();
  const save = useSaveBackup();
  const due = backupDue(state, todayIso());
  if (!due) return null;
  return (
    <div className="banner" id="backup-nudge">
      <b>{due === "first" ? "Keep your store safe" : "Time for a fresh backup"}</b>
      <span className="small">
        {due === "first"
          ? "Your store lives only on this phone. Save a backup file so a lost or broken phone doesn't mean starting again."
          : `Your store has changed since your last backup on ${formatDate(state.backedUp!)}.`}
      </span>
      <div className="acts">
        <button className="btn primary" onClick={async () => { const r = await save(); toast(r.ok ? "Backup saved. Keep the file somewhere safe" : r.msg); }}>Back up now</button>
        <button className="btn" onClick={() => update((s) => snoozeBackup(s, todayIso()))}>Not now</button>
      </div>
    </div>
  );
}
