import { describe, expect, it } from "vitest";
import { mealPlan, planCoverage } from "./mealPlan";
import { defaultState, fromCat } from "./storage";

function store(items: [string, number][]) {
  const s = defaultState();
  s.items = items.map(([id, n]) => fromCat(id, n));
  s.example = false;
  s.house = { ...s.house, adults: 2, children: 0, pets: 0, days: 3 };
  return s;
}

describe("meal plan", () => {
  it("plans three meals a day for the days to cover", () => {
    const plan = mealPlan(store([["oats", 1], ["uht", 2], ["peaches", 2], ["tuna", 4], ["pasta", 2], ["bakedbeans", 6]]));
    expect(plan).toHaveLength(3);
    expect(plan.every((d) => d.length === 3)).toBe(true);
  });

  it("uses recipes a typical first scan can make, not only plates", () => {
    const plan = mealPlan(store([["oats", 1], ["uht", 2], ["peaches", 2], ["tuna", 4], ["pasta", 2], ["bakedbeans", 6], ["tomsoup", 3]]));
    const recipes = plan.flat().filter((m) => m.recipe);
    expect(recipes.length).toBeGreaterThanOrEqual(4);
    expect(plan[0][0].recipe?.title).toMatch(/oats|porridge|breakfast|cereal/i);
  });

  it("shows gaps when the store is empty", () => {
    const plan = mealPlan(store([]));
    expect(planCoverage(plan)).toEqual({ covered: 0, total: 9 });
  });

  it("never uses more packs than the store holds", () => {
    const plan = mealPlan(store([["tuna", 1], ["crackers", 1], ["sweetcorn", 1]]));
    const tunaMeals = plan.flat().filter((m) => m.recipe?.ings.some((i) => !i.opt && i.k.includes("fish")));
    expect(tunaMeals.length).toBeLessThanOrEqual(1);
  });
});
