import { describe, expect, it } from "vitest";
import type { AppState } from "./calc";
import { fromCat } from "./storage";
import {
  firstWeekdayOfMonth, nextRotationNight, packPriceP, recordSaved, rotationDinner, rotationIcs, rotationNights,
  savedTotals, seasonFor, streakDays, streakPhrase, trackCover, useSome,
} from "./retention";

const house = { adults: 1, children: 0, pets: 0, days: 3 };
const state = (items: AppState["items"], extra: Partial<AppState> = {}): AppState =>
  ({ house, example: false, items, picked: [], kit: {}, allergies: [], diet: "none", onboarded: true, ...extra });
let n = 0;
const newUid = () => "new" + ++n;

describe("rotation night", () => {
  it("is the first chosen weekday of the month", () => {
    expect(firstWeekdayOfMonth("2026-12-15", 0)).toBe("2026-12-06");
    expect(firstWeekdayOfMonth("2026-11-30", 0)).toBe("2026-11-01");
  });
  it("rolls to next month once this month's has passed, including over the year end", () => {
    expect(nextRotationNight("2026-11-30", 0)).toBe("2026-12-06");
    expect(nextRotationNight("2026-12-06", 0)).toBe("2026-12-06");
    expect(nextRotationNight("2026-12-07", 0)).toBe("2027-01-03");
    expect(rotationNights("2026-11-30", 0, 3)).toEqual(["2026-12-06", "2027-01-03", "2027-02-07"]);
  });
  it("suggests the ready dinner that uses the most food near its date", () => {
    const tuna = { ...fromCat("tuna", 1), bb: "2026-12-10" };
    const corn = { ...fromCat("sweetcorn", 1), bb: "2026-12-20" };
    const crackers = { ...fromCat("crackers", 1), bb: "2027-09-01" };
    const d = rotationDinner(state([tuna, corn, crackers]), "2026-11-30");
    expect(d?.recipe.id).toBe("r1");
    expect(d?.uses.map((u) => u.name)).toEqual(["Tuna chunks", "Sweetcorn"]);
  });
  it("suggests nothing when nothing is near its date", () => {
    const s = state([{ ...fromCat("tuna", 1), bb: "2028-01-01" }, { ...fromCat("crackers", 1), bb: "2028-01-01" }, { ...fromCat("sweetcorn", 1), bb: "2028-01-01" }]);
    expect(rotationDinner(s, "2026-11-30")).toBeNull();
  });
  it("makes a monthly repeating calendar event", () => {
    const ics = rotationIcs(0, "2026-11-30", new Date("2026-11-30T10:00:00Z"));
    expect(ics).toContain("RRULE:FREQ=MONTHLY;BYDAY=1SU\r\n");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261206\r\n");
  });
});

describe("fully stocked streak", () => {
  const full = [fromCat("water5", 2), fromCat("oats", 2)];
  it("starts when the store reaches the goal and counts days", () => {
    const prev = state([]), next = state(full);
    trackCover(prev, next, "2026-11-01");
    expect(next.coveredSince).toBe("2026-11-01");
    expect(streakDays(next, "2026-11-30")).toBe(29);
  });
  it("says when the store drops below 3 days, and keeps the best run", () => {
    const prev = state(full, { coveredSince: "2026-11-01" });
    const next = state([fromCat("water5", 1), fromCat("oats", 2)], { coveredSince: "2026-11-01" });
    expect(trackCover(prev, next, "2026-11-30")).toBe("dropped");
    expect(next.coveredSince).toBeUndefined();
    expect(next.bestStreak).toBe(29);
  });
  it("marks milestones once", () => {
    const prev = state(full, { coveredSince: "2026-11-01" }), next = structuredClone(prev);
    expect(trackCover(prev, next, "2026-11-08")).toEqual({ milestone: 7 });
    const again = structuredClone(next);
    expect(trackCover(next, again, "2026-11-09")).toBeNull();
    expect(trackCover(again, structuredClone(again), "2026-12-01")).toEqual({ milestone: 30 });
  });
  it("never counts the example store", () => {
    const next = state(full, { example: true });
    expect(trackCover(state([]), next, "2026-11-01")).toBeNull();
    expect(next.coveredSince).toBeUndefined();
  });
  it("reads naturally", () => {
    expect(streakPhrase(1)).toBe("1 day");
    expect(streakPhrase(21)).toBe("3 weeks");
    expect(streakPhrase(40)).toBe("1 month");
    expect(streakPhrase(400)).toBe("1 year");
  });
});

describe("saved from the bin", () => {
  it("counts food eaten before its date, once", () => {
    const tuna = { ...fromCat("tuna", 3), bb: "2026-12-10" };
    const s = state([tuna]);
    expect(recordSaved(s, tuna, "2026-11-30")).toBe(true);
    expect(recordSaved(s, tuna, "2026-11-30")).toBe(false);
    expect(savedTotals(s.saved, "2026-11-30")).toEqual({ totalP: 360, yearP: 360, monthP: 360, packs: 1 });
  });
  it("does not count food already past its date", () => {
    const tuna = { ...fromCat("tuna", 1), bb: "2026-11-01" };
    expect(recordSaved(state([tuna]), tuna, "2026-11-30")).toBe(false);
  });
  it("prices unknown kinds at a default", () => {
    expect(packPriceP({ kind: null })).toBeGreaterThan(0);
  });
  it("using some packs moves them to restock and counts them", () => {
    const tuna = { ...fromCat("tuna", 3), bb: "2026-12-10" };
    const s = state([tuna]);
    useSome(s, tuna.uid, 1, "2026-11-30", newUid);
    expect(s.items[0].count).toBe(2);
    expect(s.restock?.[0].count).toBe(1);
    expect(savedTotals(s.saved, "2026-11-30").totalP).toBe(120);
    useSome(s, tuna.uid, 2, "2026-11-30", newUid);
    expect(s.items).toHaveLength(0);
    expect(s.restock?.reduce((t, r) => t + r.count, 0)).toBe(3);
  });
});

describe("seasons", () => {
  it("matches the month", () => {
    expect(seasonFor("2026-12-01").id).toBe("winter");
    expect(seasonFor("2027-04-01").id).toBe("spring");
    expect(seasonFor("2027-07-01").id).toBe("summer");
    expect(seasonFor("2026-11-30").id).toBe("autumn");
  });
});
