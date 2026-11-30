// Backup and restore, with no server. The person saves a file (to Files, iCloud Drive, Google
// Drive, email...) and can bring it back on any phone, either adding it to what is already
// there (merge) or putting it back exactly as it was (replace).
// Pure, so it is unit tested in backup.test.ts. The screens are in ui/Backup.tsx.
import type { AppState, StoreItem } from "./calc";
import { addDays, daysBetween, isIsoDate } from "./dates";
import { BACKUP_FORMAT, sanitise } from "./storage";

/** Remind again this long after the last backup, if the store has changed since. */
export const BACKUP_REMIND_DAYS = 30;
/** "Not now" hides the reminder for this long. */
export const BACKUP_SNOOZE_DAYS = 14;
/** A first backup is suggested once the store holds this many real items. */
export const BACKUP_FIRST_AT = 5;

/** This phone's own bookkeeping: never put in a backup file, so restoring can't bring back old values. */
const DEVICE_ONLY = ["backedUp", "backupSig", "backupSnooze"] as const;

export interface BackupFile {
  state: AppState;
  /** When the file was made, "YYYY-MM-DD", if it says. */
  savedOn?: string;
}

export function backupName(today: string): string {
  return `pantry-prep-backup-${today}.json`;
}

export function toBackupText(state: AppState, now: Date = new Date()): string {
  const s: Record<string, unknown> = { ...state };
  for (const k of DEVICE_ONLY) delete s[k];
  return JSON.stringify({ format: BACKUP_FORMAT, version: 1, savedAt: now.toISOString(), state: s }, null, 2);
}

/** Reads a backup file. Returns null when it isn't one. */
export function readBackup(text: string): BackupFile | null {
  try {
    const parsed = JSON.parse(text);
    if (!parsed || parsed.format !== BACKUP_FORMAT) return null;
    const raw = { ...parsed.state };
    for (const k of DEVICE_ONLY) delete raw[k];
    const state = sanitise(raw);
    if (!state) return null;
    state.onboarded = true;
    const savedOn = typeof parsed.savedAt === "string" ? parsed.savedAt.slice(0, 10) : "";
    return { state, ...(isIsoDate(savedOn) ? { savedOn } : {}) };
  } catch {
    return null;
  }
}

/** A short fingerprint of what's in the store, to tell whether it changed since the last backup. */
export function storeSig(s: AppState): string {
  const parts = [JSON.stringify(s.house), ...s.items.map((i) => `${i.uid}:${i.count}:${i.bb || ""}`).sort()];
  let h = 5381;
  for (const ch of parts.join("|")) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return h.toString(36) + "." + s.items.length;
}

/** Marks the store as backed up today. Edits `s` in place. */
export function markBackedUp(s: AppState, today: string) {
  s.backedUp = today;
  s.backupSig = storeSig(s);
  delete s.backupSnooze;
}

export type BackupDue = "first" | "stale" | null;

/** Whether to show the gentle "back up your store" reminder, and which wording. */
export function backupDue(s: AppState, today: string): BackupDue {
  if (s.example || !s.onboarded) return null;
  if (s.backupSnooze && isIsoDate(s.backupSnooze) && today < s.backupSnooze) return null;
  if (!s.backedUp || !isIsoDate(s.backedUp)) return s.items.length >= BACKUP_FIRST_AT ? "first" : null;
  if (s.backupSig === storeSig(s)) return null;
  return daysBetween(s.backedUp, today) >= BACKUP_REMIND_DAYS ? "stale" : null;
}

export function snoozeBackup(s: AppState, today: string) {
  s.backupSnooze = addDays(today, BACKUP_SNOOZE_DAYS);
}

type WithUid = { uid: string };
const isUidList = (v: unknown): v is WithUid[] => Array.isArray(v) && v.every((x) => x && typeof x === "object" && typeof (x as WithUid).uid === "string");
const isStrList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Same food, same pack, same date: what the backup holds is already on this phone under another id. */
const itemKey = (i: StoreItem) => `${i.cat || ""}|${i.name.toLowerCase()}|${i.pack.toLowerCase()}|${i.bb || ""}|${i.count}`;

export interface MergeResult {
  state: AppState;
  /** Items from the backup added to this phone's store. */
  added: number;
}

/**
 * Adds a backup to the store on this phone. Nothing on this phone is removed or changed:
 * items are added when they aren't here already, lists are joined, and settings already set
 * here are kept (the backup's are used when this phone still has the example store).
 * Works for fields added later too: lists of things with ids are joined by id.
 */
export function mergeBackup(mine: AppState, file: AppState): MergeResult {
  const fresh = mine.example || !mine.onboarded;
  const base: AppState = fresh ? { ...structuredClone(mine), items: [], picked: [] } : structuredClone(mine);
  const theirs = structuredClone(file);
  const out: Record<string, unknown> = { ...theirs, ...base };
  for (const k of Object.keys(theirs) as (keyof AppState)[]) {
    const a = base[k] as unknown, b = theirs[k] as unknown;
    if (a === undefined) continue;
    if (isUidList(a) && isUidList(b)) {
      const ids = new Set(a.map((x) => x.uid));
      out[k] = [...a, ...b.filter((x) => !ids.has(x.uid))];
    } else if (isStrList(a) && isStrList(b)) {
      out[k] = [...new Set([...a, ...b])];
    } else if (isPlain(a) && isPlain(b) && k !== "house") {
      out[k] = { ...b, ...a };
    }
  }
  // Items: also skip ones that match an item here exactly, so restoring twice doesn't double up.
  const ids = new Set(base.items.map((i) => i.uid)), keys = new Set(base.items.map(itemKey));
  const extra = theirs.items.filter((i) => !ids.has(i.uid) && !keys.has(itemKey(i)));
  out.items = [...base.items, ...extra];
  if (fresh) {
    out.house = theirs.house;
    out.diet = theirs.diet;
    if (theirs.baby) out.baby = true;
  } else if (out.diet === "none") {
    out.diet = theirs.diet;
  }
  if (theirs.kitChecked && (!base.kitChecked || theirs.kitChecked > base.kitChecked)) out.kitChecked = theirs.kitChecked;
  out.example = false;
  out.onboarded = true;
  return { state: sanitise(out) ?? base, added: extra.length };
}

/** For replace: the file's store, keeping this phone's own backup bookkeeping. */
export function replaceWithBackup(mine: AppState, file: AppState): AppState {
  const out = structuredClone(file);
  for (const k of DEVICE_ONLY) if (mine[k] !== undefined) (out as any)[k] = mine[k];
  return out;
}
