import { describe, expect, it } from "vitest";
import { CATALOGUE } from "./data";
import { packGrams, packNutrition, referenceFor } from "./nutrition";

describe("packGrams", () => {
  it("reads common pack sizes", () => {
    expect(packGrams("400 g tin")).toBe(400);
    expect(packGrams("4 x 400g")).toBe(1600);
    expect(packGrams("1 L carton")).toBe(1000);
    expect(packGrams("6 pack")).toBe(0);
  });
});

describe("referenceFor", () => {
  it("picks the specific food from the name before the kind's default", () => {
    expect(referenceFor("fish", "John West sardines in sunflower oil")!.id).toBe("sardines");
    expect(referenceFor("fish", "Tesco something fishy")!.id).toBe("tuna");
    expect(referenceFor("pasta", "Heinz spaghetti hoops")!.id).toBe("pastasauce");
  });
  it("knows nothing for an unknown kind", () => {
    expect(referenceFor(null, "tuna")).toBeNull();
  });
});

describe("packNutrition", () => {
  it("scales per-100 g values to the pack", () => {
    expect(packNutrition("beans", "Baked beans", "415 g tin")).toMatchObject({ kcal: 332, protein: 20, fibre: 16 });
  });
  it("treats a big bag of rice as dry rice, not a cooked pouch", () => {
    expect(packNutrition("rice", "Basmati", "1 kg bag")!.ref).toBe("rice");
    expect(packNutrition("rice", "Microwave rice", "250 g pouch")!.ref).toBe("ricepouch");
  });
  it("gives up without a pack size", () => {
    expect(packNutrition("crackers", "Crackers", "")).toBeNull();
  });
  it("agrees with the built-in catalogue within 15% on energy", () => {
    for (const c of CATALOGUE) {
      const r = packNutrition(c.kind, c.name, c.pack);
      if (!r || !c.kcal) continue;
      expect(Math.abs(r.kcal - c.kcal) / c.kcal, c.id).toBeLessThan(0.15);
    }
  });
});
