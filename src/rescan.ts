// Quick re-scan: photograph a shelf you already logged and see what's gone, what's new and what
// changed, then update the store in one go. Pure, tested in rescan.test.ts.
import type { StoreItem } from "./calc";
import type { ScannedItem } from "./scanResult";

export interface RescanChange {
  /** Matching store rows, earliest date first: counts come off these first. */
  rows: StoreItem[];
  name: string;
  had: number;
  seen: number;
  scanned: ScannedItem;
}

export interface RescanDiff {
  /** Seen in the photo and not in the store. */
  added: ScannedItem[];
  /** In both, with a different count. */
  changed: RescanChange[];
  /** In both with the same count. */
  same: number;
  /** In the store and not seen in the photo. */
  gone: StoreItem[];
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** A key that lines up a scanned product with store rows: the catalogue id, else the name. */
function keyOf(x: { cat: string | null; name: string }): string {
  return x.cat ? `c:${x.cat}` : `n:${norm(x.name)}`;
}

const dateOf = (it: StoreItem) => it.bb || it.added || "9999-12-31";

/**
 * Lines up a fresh scan with the store. `scope` limits which store items the photo is
 * expected to show (for example one food group, or everything). Items outside it are never
 * marked gone.
 */
export function rescanDiff(items: StoreItem[], scanned: ScannedItem[], scope: (it: StoreItem) => boolean = () => true): RescanDiff {
  const byKey = new Map<string, StoreItem[]>();
  for (const it of items) {
    const k = keyOf(it);
    byKey.set(k, [...(byKey.get(k) || []), it]);
  }
  const seenKeys = new Set<string>();
  const added: ScannedItem[] = [], changed: RescanChange[] = [];
  let same = 0;
  // Several scanned lines can be the same product (two stacks of tins): add them up.
  const merged = new Map<string, ScannedItem>();
  for (const s of scanned.filter((x) => x.keep)) {
    const k = keyOf(s), m = merged.get(k);
    merged.set(k, m ? { ...m, count: m.count + s.count, bb: m.bb && s.bb ? (m.bb < s.bb ? m.bb : s.bb) : m.bb || s.bb } : s);
  }
  for (const [k, s] of merged) {
    seenKeys.add(k);
    const rows = byKey.get(k);
    if (!rows) { added.push(s); continue; }
    const had = rows.reduce((n, r) => n + r.count, 0);
    if (had === s.count) same += 1;
    else changed.push({ rows: [...rows].sort((a, b) => (dateOf(a) < dateOf(b) ? -1 : 1)), name: rows[0].name, had, seen: s.count, scanned: s });
  }
  const gone = items.filter((it) => scope(it) && !seenKeys.has(keyOf(it)));
  return { added, changed, same, gone };
}

/**
 * How to bring the rows of one product to the count seen. Fewer: take packs off the
 * earliest-dated rows first, as those get eaten first. More: one new row for the extra packs.
 */
export function planCount(c: RescanChange): { set: { uid: string; count: number }[]; eaten: { item: StoreItem; count: number }[]; extra: number } {
  if (c.seen > c.had) return { set: [], eaten: [], extra: c.seen - c.had };
  let take = c.had - c.seen;
  const set: { uid: string; count: number }[] = [], eaten: { item: StoreItem; count: number }[] = [];
  for (const r of c.rows) {
    if (!take) break;
    const off = Math.min(take, r.count);
    take -= off;
    set.push({ uid: r.uid, count: r.count - off });
    eaten.push({ item: r, count: off });
  }
  return { set, eaten, extra: 0 };
}
