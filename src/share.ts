// Sharing a store with the rest of the household, with no server and no accounts.
//
// Each change is stamped with the time it was made (stampChanges). "Send to my household"
// packs the store into a link, compressed into the part after # so it never reaches any
// web server, not even ours. Opening the link on another phone merges the two stores:
// for each item the newer change wins, and removals travel as small "tombstones".
// Pure apart from the browser's built-in compression, tested in share.test.ts.
import type { AppState, StoreItem } from "./calc";
import { sanitise } from "./storage";

export const SHARE_PARAM = "share";
/** Removals older than this are forgotten, so the link stays short. */
const TOMB_DAYS = 180;

type Stamped = { uid: string; upd?: number };

function strip<T extends Stamped>(x: T): Omit<T, "upd"> {
  const { upd: _u, ...rest } = x;
  return rest;
}
const same = (a: Stamped, b: Stamped) => JSON.stringify(strip(a)) === JSON.stringify(strip(b));

/** The settings that travel as one block: whoever changed them last wins. */
function settingsOf(s: AppState) {
  return { house: s.house, baby: !!s.baby, allergies: s.allergies, diet: s.diet, kit: s.kit, picked: s.picked, rotationDay: s.rotationDay ?? null, region: s.region ?? null };
}

function stampList<T extends Stamped>(prev: T[], next: T[], prefix: string, tomb: Record<string, number>, now: number) {
  const before = new Map(prev.map((x) => [x.uid, x]));
  for (const x of next) {
    const p = before.get(x.uid);
    if (!p || !same(p, x)) x.upd = now;
    before.delete(x.uid);
  }
  for (const uid of before.keys()) tomb[prefix + uid] = now;
}

/** Records when each item, restock line and setting last changed. Edits `next` in place. */
export function stampChanges(prev: AppState, next: AppState, now: number = Date.now()) {
  const tomb = { ...(next.tomb || {}) };
  stampList(prev.items, next.items, "i:", tomb, now);
  stampList(prev.restock || [], next.restock || [], "r:", tomb, now);
  if (JSON.stringify(settingsOf(prev)) !== JSON.stringify(settingsOf(next))) next.setUpd = now;
  const cutoff = now - TOMB_DAYS * 86400000;
  for (const [k, t] of Object.entries(tomb)) if (t < cutoff) delete tomb[k];
  if (Object.keys(tomb).length) next.tomb = tomb;
  else delete next.tomb;
}

export interface MergeStats {
  added: number;
  updated: number;
  removed: number;
}

function mergeList<T extends Stamped>(mine: T[], theirs: T[], prefix: string, tomb: Record<string, number>): T[] {
  const out = new Map(mine.map((x) => [x.uid, x]));
  for (const t of theirs) {
    const m = out.get(t.uid);
    if (!m || (t.upd || 0) > (m.upd || 0)) out.set(t.uid, t);
  }
  for (const [uid, x] of out) {
    const gone = tomb[prefix + uid];
    if (gone && gone >= (x.upd || 0)) out.delete(uid);
  }
  return [...out.values()];
}

function statsOf(mine: Stamped[], merged: Stamped[]): MergeStats {
  const before = new Map(mine.map((x) => [x.uid, x]));
  const after = new Set(merged.map((x) => x.uid));
  return {
    added: merged.filter((x) => !before.has(x.uid)).length,
    updated: merged.filter((x) => before.has(x.uid) && !same(before.get(x.uid)!, x)).length,
    removed: mine.filter((x) => !after.has(x.uid)).length,
  };
}

/** Merges another phone's store into this one. Neither input is changed. */
export function mergeStores(mine: AppState, theirs: AppState): { state: AppState; stats: MergeStats } {
  const tomb: Record<string, number> = { ...(mine.tomb || {}) };
  for (const [k, t] of Object.entries(theirs.tomb || {})) tomb[k] = Math.max(tomb[k] || 0, t);
  const out: AppState = structuredClone(mine);
  out.items = mergeList<StoreItem>(structuredClone(mine.items), structuredClone(theirs.items), "i:", tomb);
  const stats = statsOf(mine.items, out.items);
  const restock = mergeList<StoreItem>(structuredClone(mine.restock || []), structuredClone(theirs.restock || []), "r:", tomb);
  if (restock.length) out.restock = restock;
  else delete out.restock;
  if (Object.keys(tomb).length) out.tomb = tomb;
  const saved = new Map((mine.saved || []).map((x) => [x.uid, x]));
  for (const x of theirs.saved || []) if (!saved.has(x.uid)) saved.set(x.uid, x);
  if (saved.size) out.saved = [...saved.values()].slice(-500);
  if ((theirs.setUpd || 0) > (mine.setUpd || 0)) {
    const t = settingsOf(theirs);
    Object.assign(out, { house: t.house, allergies: t.allergies, diet: t.diet, kit: t.kit, picked: t.picked, setUpd: theirs.setUpd });
    if (t.baby) out.baby = true; else delete out.baby;
    if (t.rotationDay !== null) out.rotationDay = t.rotationDay; else delete out.rotationDay;
    if (t.region !== null) out.region = t.region; else delete out.region;
  }
  if (theirs.kitChecked && (!mine.kitChecked || theirs.kitChecked > mine.kitChecked)) out.kitChecked = theirs.kitChecked;
  out.example = false;
  return { state: out, stats };
}

export interface SharePayload {
  from: string;
  /** When it was sent, ms. */
  at: number;
  state: AppState;
}

/** What goes in the link: the store without this phone's own bits (streak, name, welcome). */
function shareable(s: AppState): Partial<AppState> {
  const { onboarded: _o, coveredSince: _c, bestStreak: _b, cheered: _h, me: _m, example: _e, ...rest } = s;
  return rest;
}

function toB64url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** The text after "#share=": "z" + compressed, or "j" + plain where the browser can't compress. */
export async function encodeShare(state: AppState, from: string, at: number = Date.now()): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify({ v: 1, from: from.slice(0, 40), at, state: shareable(state) }));
  if (typeof CompressionStream === "function") return "z" + toB64url(await pipe(json, new CompressionStream("deflate-raw")));
  return "j" + toB64url(json);
}

export async function decodeShare(code: string): Promise<SharePayload | null> {
  try {
    const body = fromB64url(code.slice(1));
    const bytes = code[0] === "z" ? await pipe(body, new DecompressionStream("deflate-raw")) : code[0] === "j" ? body : null;
    if (!bytes) return null;
    const raw = JSON.parse(new TextDecoder().decode(bytes));
    if (!raw || raw.v !== 1) return null;
    const state = sanitise({ ...raw.state, onboarded: true });
    if (!state) return null;
    return { from: String(raw.from || "").slice(0, 40), at: Number(raw.at) || 0, state };
  } catch {
    return null;
  }
}

export function shareLink(base: string, code: string): string {
  return `${base.split("#")[0]}#${SHARE_PARAM}=${code}`;
}

/** The share code in a link's hash, if it has one. */
export function shareCodeIn(hash: string): string | null {
  const m = hash.match(new RegExp(`^#${SHARE_PARAM}=([zj][A-Za-z0-9_-]+)$`));
  return m ? m[1] : null;
}
