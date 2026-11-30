// A rough day-by-day meal plan from what is in the store: breakfast, lunch and dinner for each day
// to cover, using recipes the household can make and then simple plates from what is left.
// Each batch of a recipe (feeding `serves` people) takes one "use" of each required ingredient:
// a tin, or about two portions of a big bag, so the plan runs out when the food does. It is a guide, not a nutrition plan.
import { unsuitable } from "./allergens";
import { people, type AppState } from "./calc";
import { KINDS, RECIPES, type Recipe } from "./data";

export type Slot = "Breakfast" | "Lunch" | "Dinner";
export const SLOTS: Slot[] = ["Breakfast", "Lunch", "Dinner"];

export interface Meal {
  slot: Slot;
  /** A recipe to make, scaled to the household. */
  recipe?: Recipe;
  batches?: number;
  /** When no recipe fits: a simple plate from the store, or a gap to fill. */
  plate?: string;
  gap?: boolean;
}

// Kinds that suit a breakfast. Recipes whose required ingredients are all of these are breakfasts;
// anything that isn't purely sweet can be a lunch or dinner.
const BREAKFAST_KINDS = new Set(["oats", "cereal", "milk", "fruit", "driedfruit", "honey", "juice", "nutbutter", "pudding", "crackers", "wraps"]);
const isBreakfast = (r: Recipe) => r.ings.filter((i) => !i.opt).every((i) => i.k.some((k) => BREAKFAST_KINDS.has(k)));
const isSweet = (r: Recipe) => r.ings.filter((i) => !i.opt).every((i) => i.k.some((k) => ["fruit", "driedfruit", "pudding", "honey"].includes(k)));

function stockOf(state: AppState): Record<string, number> {
  const k: Record<string, number> = {};
  // Counted in "uses": one tin is one use, a big bag (oats, pasta) is several, about two people's worth each.
  for (const it of state.items) if (it.kind && it.kind !== "water" && it.count > 0) k[it.kind] = (k[it.kind] || 0) + it.count * Math.max(1, Math.floor((it.portions || 0) / 2));
  return k;
}

/** Takes the packs a recipe needs from the stock, or returns false (and takes nothing) if it can't. */
function take(r: Recipe, batches: number, stock: Record<string, number>): boolean {
  const picks: string[] = [];
  for (const ing of r.ings.filter((i) => !i.opt)) {
    const k = ing.k.find((x) => (stock[x] || 0) >= batches);
    if (!k) return false;
    picks.push(k);
  }
  for (const k of picks) stock[k] -= batches;
  return true;
}

/** A simple plate from the two fullest kinds left, for meals no recipe covers. */
function plate(slot: Slot, stock: Record<string, number>, n: number): string | null {
  const left = Object.entries(stock).filter(([k, c]) => c >= 1 && k !== "oil");
  const morning = left.filter(([k]) => BREAKFAST_KINDS.has(k));
  const pick = (slot === "Breakfast" && morning.length ? morning : left).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k);
  if (!pick.length) return null;
  const per = Math.max(1, Math.ceil(n / 2));
  for (const k of pick) stock[k] = Math.max(0, stock[k] - per);
  const names = pick.map((k) => (KINDS[k] || k).toLowerCase());
  return names.length === 1 ? `${names[0].replace(/^./, (c) => c.toUpperCase())} on its own` : `Plate of ${names.join(" and ")}`;
}

export function mealPlan(state: AppState, days = state.house.days): Meal[][] {
  const n = Math.max(1, people(state.house));
  const stock = stockOf(state);
  const usable = RECIPES.filter((r) => !unsuitable(r, state.allergies, state.diet));
  const used = new Map<string, number>();
  const plan: Meal[][] = [];
  for (let d = 0; d < days; d++) {
    const day: Meal[] = [];
    for (const slot of SLOTS) {
      const fits = usable.filter((r) => (slot === "Breakfast" ? isBreakfast(r) : !isSweet(r)))
        // Variety first: the least-used recipe, then no-cook ones (power cuts), then the most filling.
        .sort((a, b) => (used.get(a.id) || 0) - (used.get(b.id) || 0) || Number(a.cook) - Number(b.cook) || b.serves - a.serves);
      let meal: Meal | null = null;
      for (const r of fits) {
        const batches = Math.ceil(n / r.serves);
        if (take(r, batches, stock)) { meal = { slot, recipe: r, batches }; used.set(r.id, (used.get(r.id) || 0) + 1); break; }
      }
      if (!meal) {
        const p = plate(slot, stock, n);
        meal = p ? { slot, plate: p } : { slot, gap: true };
      }
      day.push(meal);
    }
    plan.push(day);
  }
  return plan;
}

/** How many meals in the plan are covered (a recipe or a plate), out of all of them. */
export function planCoverage(plan: Meal[][]): { covered: number; total: number } {
  const all = plan.flat();
  return { covered: all.filter((m) => !m.gap).length, total: all.length };
}

export const mealText = (m: Meal) =>
  m.recipe ? `${m.recipe.title}${m.batches && m.batches > 1 ? ` (×${m.batches})` : ""}${m.recipe.cook ? ", needs a stove" : ""}` : m.plate ? `${m.plate}` : "Nothing left: top up";
