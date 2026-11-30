import { useState } from "react";
import { plural, RecipeCard, sortedRecipes } from "./common";
import { useApp } from "./appState";
import { mealPlan, mealText, planCoverage } from "../mealPlan";

/** Breakfast, lunch and dinner for each day to cover, from what is in the store. */
export function MealPlanCard() {
  const { state, openSheet } = useApp();
  const plan = mealPlan(state), cov = planCoverage(plan);
  return (
    <details className="card fold meal-plan" id="meal-plan" open={cov.covered > 0}>
      <summary className="card-head"><h2>Your {plan.length}-day meal plan</h2><span className="small muted num">{cov.covered} of {cov.total} meals</span></summary>
      <div>
        <p className="small muted">A rough plan from what you have, scaled for {state.house.adults + state.house.children} {state.house.adults + state.house.children === 1 ? "person" : "people"}. It is included when you print your emergency pack.</p>
        {plan.map((day, d) => (
          <div className="plan-day" key={d}>
            <h3>Day {d + 1}</h3>
            <ul>
              {day.map((m) => (
                <li key={m.slot} className={m.gap ? "gap" : undefined}>
                  <span className="slot">{m.slot}</span>
                  {m.recipe ? <button className="link-btn" onClick={() => openSheet({ kind: "recipe", id: m.recipe!.id })}>{mealText(m)}</button> : <span>{mealText(m)}</span>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}

type Filter = "all" | "ready" | "nocook" | "picked";
const FILTERS: [Filter, string][] = [["all", "All"], ["ready", "Can make now"], ["nocook", "No cooking"], ["picked", "Print list"]];

export function Recipes() {
  const { state } = useApp();
  const [filter, setFilter] = useState<Filter>("all");
  const [showUnsuitable, setShowUnsuitable] = useState(false);
  const list = sortedRecipes(state, showUnsuitable);
  const ready = list.filter((x) => x.s.ready).length;
  const hidden = sortedRecipes(state, true).length - sortedRecipes(state, false).length;
  const shown = list.filter((x) => filter === "all" || (filter === "ready" && x.s.ready) || (filter === "nocook" && !x.r.cook) || (filter === "picked" && state.picked.includes(x.r.id)));

  return (
    <>
      <p className="muted small">You can make <b style={{ color: "var(--ink)" }}>{ready} of {list.length}</b> recipes with what is in your store. Tap one to see the method or add it to your print cards.</p>
      {hidden > 0 && (
        <p className="small muted">
          {showUnsuitable
            ? `Showing every recipe, including ${plural(hidden, "one", "ones")} that may not suit your allergies or diet. `
            : `${plural(hidden, "recipe is", "recipes are")} hidden because of your allergies or diet. `}
          <button className="link-btn" id="toggle-unsuitable" onClick={() => setShowUnsuitable(!showUnsuitable)}>{showUnsuitable ? "Hide them" : "Show them"}</button>
        </p>
      )}
      <MealPlanCard />
      <div className="chips" role="group" aria-label="Filter recipes">
        {FILTERS.map(([id, label]) => <button key={id} className="chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}
      </div>
      <div className="recipe-list">
        {shown.length ? shown.map((x) => <RecipeCard key={x.r.id} r={x.r} s={x.s} />) : <p className="muted">No recipes match this filter yet.</p>}
      </div>
    </>
  );
}
