// Small shared pieces: number formatting, colours per food group, rings, steppers, recipe cards.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { unsuitable } from "../allergens";
import * as C from "../calc";
import { dropRestock, type AppState, type StoreItem } from "../calc";
import { CATALOGUE, KINDS, RECIPES, type GroupId, type Ingredient, type Recipe } from "../data";
import { fromCat } from "../storage";
import { useApp } from "./appState";
import { reducedMotion } from "./feel";
export { haptic } from "./feel";

export const fmt = (n: number) => Math.round(n).toLocaleString("en-GB");
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const ingLabel = (i: Ingredient) => i.k.map((k) => KINDS[k]).join(" or ");

export const GCOL: Record<GroupId, string> = { water: "var(--water)", fruitveg: "var(--fibre)", starchy: "var(--warn)", protein: "var(--protein)", dairy: "var(--water)", oils: "var(--energy)", other: "var(--muted)" };
// Darker text versions of GCOL, for labels on tinted chips (contrast 4.5:1).
export const GINK: Record<GroupId, string> = { water: "var(--water-ink)", fruitveg: "var(--fibre-ink)", starchy: "var(--warn-ink)", protein: "var(--protein-ink)", dairy: "var(--water-ink)", oils: "var(--energy-ink)", other: "var(--muted)" };
export const GSHORT: Record<GroupId, string> = { water: "H₂O", fruitveg: "FV", starchy: "SC", protein: "PR", dairy: "DA", oils: "OI", other: "EX" };
export const LEVEL_WORD = { ok: "On track", warn: "Nearly there", bad: "Short" };

export function GroupDot({ group, children, tint = 15 }: { group: GroupId; children: ReactNode; tint?: number }) {
  return <div className="dot" style={{ background: `color-mix(in srgb,${GCOL[group]} ${tint}%,transparent)`, color: GINK[group] }}>{children}</div>;
}

/** Starts at 0 on first draw, then eases to the value, so rings fill and numbers count up when a screen opens. */
function useEased(target: number, ms = 900) {
  const [v, setV] = useState(() => (reducedMotion() ? target : 0));
  const from = useRef(v);
  useEffect(() => {
    if (reducedMotion()) { setV(target); from.current = target; return; }
    const start = performance.now(), a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms), e = 1 - Math.pow(1 - t, 4);
      const x = a + (target - a) * e;
      from.current = x; setV(x);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/** A number that counts up to its value. `format` turns the in-between value into text. */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const v = useEased(value);
  return <>{format(v)}</>;
}

export function Ring({ pct, color, size, stroke }: { pct: number; color: string; size: number; stroke: number }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, p = useEased(Math.max(0, Math.min(1, pct)), 1100);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
      {p > 0.001 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c.toFixed(1)} strokeDashoffset={(c * (1 - p)).toFixed(1)} />}
    </svg>
  );
}

export function Stepper({ value, onStep, less, more }: { value: number; onStep: (d: number) => void; less: string; more: string }) {
  return (
    <div className="stepper">
      <button type="button" onClick={() => onStep(-1)} aria-label={less}>−</button>
      <span className="num">{value}</span>
      <button type="button" onClick={() => onStep(1)} aria-label={more}>+</button>
    </div>
  );
}

/** Why a recipe doesn't suit the household's allergies or diet, or null. */
export const whyNot = (r: Recipe, s: AppState) => unsuitable(r, s.allergies, s.diet);

export function sortedRecipes(s: AppState, all = false) {
  return C.sortedRecipes(s.items).filter((x) => all || !whyNot(x.r, s));
}
export const pickedRecipes = (s: AppState) => RECIPES.filter((r) => s.picked.includes(r.id));

export function MatchBadge({ s }: { s: { ready: boolean; have: number; req: number } }) {
  const l = s.ready ? "ok" : s.have / s.req >= 0.5 ? "warn" : "bad";
  return <span className={`match st-${l}`}>{s.ready ? "✓ Ready" : `${s.have} of ${s.req}`}</span>;
}

export function RecipeCard({ r, s }: { r: Recipe; s: ReturnType<typeof C.recipeStatus> }) {
  const { state, openSheet } = useApp();
  const on = state.picked.includes(r.id);
  const why = whyNot(r, state);
  return (
    <button className="rcard" data-recipe={r.id} onClick={() => openSheet({ kind: "recipe", id: r.id })}>
      <div className="rcard-top"><h3>{r.title}</h3><MatchBadge s={s} /></div>
      <div className="meta"><span>Serves {r.serves}</span><span>{r.cook ? "Camping stove" : "No cooking"}</span>{on && <span className="on-list">On print list</span>}</div>
      <div className="ings">
        {r.ings.filter((i) => !i.opt).map((i, n) => {
          const got = i.k.some((k) => s.held[k]);
          return <span key={n} className={`ing ${got ? "have" : "miss"}`}>{ingLabel(i)}</span>;
        })}
      </div>
      {!s.ready && <OneAway r={r} s={s} />}
      {why && <p className="small warn-text">{why}</p>}
    </button>
  );
}

/** The required ingredients a recipe is missing from the store. */
export const missingIngs = (r: Recipe, held: Record<string, number>) => r.ings.filter((i) => !i.opt && !i.k.some((k) => held[k]));

/** Puts one pack of each missing ingredient on the restock list (shown under Top up), and says what was added. */
export function addMissingToList(s: AppState, r: Recipe): string[] {
  const added: string[] = [];
  for (const ing of missingIngs(r, C.kindsHeld(s.items))) {
    const c = CATALOGUE.find((x) => ing.k.includes(x.kind));
    if (!c || s.restock?.some((x) => x.cat === c.id)) continue;
    s.restock = [...(s.restock || []), { ...fromCat(c.id, 1), note: `For ${r.title}` }];
    added.push(c.name);
  }
  return added;
}

/** On a recipe card: the one thing that would make it, if only one is missing. Adding it is in the recipe sheet. */
export function OneAway({ r, s }: { r: Recipe; s: { held: Record<string, number> } }) {
  const miss = missingIngs(r, s.held);
  if (miss.length !== 1) return null;
  return <p className="one-away small">1 item away: {ingLabel(miss[0])}</p>;
}

/** Adds an item, merging with a matching row (same catalogue item, name and best-before date). */
export function addItem(s: AppState, item: StoreItem) {
  const ex = item.cat && s.items.find((x) => x.cat === item.cat && x.name === item.name && (x.bb || "") === (item.bb || ""));
  if (ex) ex.count += item.count; // keeps the older added day, so an estimate never warns late
  else s.items.push(item);
  // Buying something that was on the restock list ticks it off.
  if (s.restock?.length) {
    const i = s.restock.findIndex((r) => (item.cat ? r.cat === item.cat : r.name === item.name));
    if (i >= 0) dropRestock(s, s.restock[i].uid);
  }
}
