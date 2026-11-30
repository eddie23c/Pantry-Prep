// Quick re-scan review: after photographing a shelf again, show what's gone, new and changed,
// and update the store in one tap.
import { useState } from "react";
import type { StoreItem } from "../calc";
import { GROUP_ORDER, GROUPS, type GroupId } from "../data";
import { todayIso } from "../dates";
import { planCount, rescanDiff } from "../rescan";
import { useSome } from "../retention";
import type { ScannedItem } from "../scanResult";
import { uid } from "../storage";
import { addItem, plural } from "./common";
import { useApp } from "./appState";

type Scope = "shelf" | "all" | "pictured" | GroupId;

const toItem = (s: ScannedItem, count: number, today: string): StoreItem => ({
  uid: uid(), cat: s.cat, name: s.name, pack: s.pack, group: s.group, kind: s.kind, kcal: s.kcal, protein: s.protein,
  fibre: s.fibre, portions: s.portions, litres: s.litres, count, added: today, ...(s.bb ? { bb: s.bb } : {}),
});

export function RescanReview({ scanned, onAgain }: { scanned: ScannedItem[]; onAgain: () => void }) {
  const { state, update, toast, closeSheet, go } = useApp();
  const groups = GROUP_ORDER.filter((g) => state.items.some((it) => it.group === g));
  // Default: the food groups seen in the photo, so re-scanning one shelf doesn't mark the rest of the store as gone.
  const seenGroups = new Set(scanned.filter((s) => s.keep).map((s) => s.group));
  const [scope, setScope] = useState<Scope>("shelf");
  const scopeFn = (it: StoreItem) => scope === "all" || (scope === "shelf" ? seenGroups.has(it.group) : scope !== "pictured" && it.group === scope);
  const diff = rescanDiff(state.items, scanned, scopeFn);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const toggle = (k: string) => setSkip((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const gone = diff.gone.filter((it) => !skip.has("g" + it.uid));
  const added = diff.added.filter((_, i) => !skip.has("a" + i));
  const changed = diff.changed.filter((_, i) => !skip.has("c" + i));
  const total = gone.length + added.length + changed.length;

  const apply = () => {
    const before = structuredClone(state), today = todayIso();
    update((s) => {
      for (const a of added) addItem(s, toItem(a, a.count, today));
      for (const c of changed) {
        const plan = planCount(c);
        for (const e of plan.eaten) useSome(s, e.item.uid, e.count, today, uid);
        if (plan.extra) addItem(s, toItem(c.scanned, plan.extra, today));
      }
      for (const it of gone) useSome(s, it.uid, it.count, today, uid);
    });
    const used = gone.length + changed.filter((c) => c.seen < c.had).length;
    toast(`Store updated${used ? `. ${plural(used, "item", "items")} on your restock list` : ""}`, { label: "Undo", run: () => update((s) => { Object.assign(s, structuredClone(before)); }) });
    closeSheet(); go("home");
  };

  return (
    <>
      <div className="card">
        <p className="small"><b>These photos show</b></p>
        <div className="chips" role="group" aria-label="What the photos show">
          {([["shelf", "This shelf"], ["all", "My whole store"], ...groups.map((g) => [g, GROUPS[g].label]), ["pictured", "Only what's pictured"]] as [Scope, string][]).map(([id, label]) => (
            <button key={id} className="chip" aria-pressed={scope === id} onClick={() => setScope(id)}>{label}</button>
          ))}
        </div>
        <p className="small muted">{scope === "pictured" ? "Nothing is marked as gone. Only counts and new food are updated." : scope === "shelf" ? `Food from the same groups (${[...seenGroups].map((g) => GROUPS[g].label.toLowerCase()).join(", ")}) that isn't in the photos is listed as gone.` : "Food that should be in the photos but isn't is listed as gone."}</p>
      </div>
      <div className="card rescan" id="rescan-review">
        {diff.gone.length > 0 && <h3 className="rescan-h">Gone <span className="muted small">used up or moved</span></h3>}
        {diff.gone.map((it) => (
          <label className="scan-row" key={"g" + it.uid}>
            <input type="checkbox" checked={!skip.has("g" + it.uid)} onChange={() => toggle("g" + it.uid)} aria-label={`Mark ${it.name} as used`} />
            <span className="row-main"><span className="t">{it.count > 1 ? `${it.count} × ` : ""}{it.name}</span><span className="s">Not seen. Goes on your restock list</span></span>
          </label>
        ))}
        {diff.changed.length > 0 && <h3 className="rescan-h">Changed</h3>}
        {diff.changed.map((c, i) => (
          <label className="scan-row" key={"c" + i}>
            <input type="checkbox" checked={!skip.has("c" + i)} onChange={() => toggle("c" + i)} aria-label={`Update ${c.name}`} />
            <span className="row-main"><span className="t">{c.name}</span><span className="s num">{c.had} → {c.seen}{c.seen < c.had ? `, ${c.had - c.seen} used` : `, ${c.seen - c.had} new`}</span></span>
          </label>
        ))}
        {diff.added.length > 0 && <h3 className="rescan-h">New</h3>}
        {diff.added.map((a, i) => (
          <label className="scan-row" key={"a" + i}>
            <input type="checkbox" checked={!skip.has("a" + i)} onChange={() => toggle("a" + i)} aria-label={`Add ${a.name}`} />
            <span className="row-main"><span className="t">{a.count} × {a.name}</span><span className="s">{a.pack || GROUPS[a.group].label}{a.conf === "low" ? " · check the count" : ""}</span></span>
          </label>
        ))}
        {!diff.gone.length && !diff.changed.length && !diff.added.length && <p className="empty-line">Everything matches your store.</p>}
        {diff.same > 0 && <p className="small muted">{plural(diff.same, "item matches", "items match")} your store already.</p>}
      </div>
      <button className="btn primary block" id="rescan-apply" disabled={!total} onClick={apply}>Update {plural(total, "item", "items")}</button>
      <button className="btn block" onClick={onAgain}>Try other photos</button>
    </>
  );
}
