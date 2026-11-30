import { describe, expect, it } from "vitest";
import type { AppState } from "../calc";
import { defaultState } from "../storage";
import { MAX_REMINDERS, reminderPlan, useByIcs } from "./reminders";

function state(items: { name: string; bb?: string; added?: string; kind?: string }[], extra: Partial<AppState> = {}): AppState {
  const s = defaultState();
  s.example = false;
  s.items = items.map((it, i) => ({ ...s.items[0], uid: "u" + i, added: undefined, ...it }));
  return { ...s, ...extra };
}

const dated = (r: ReturnType<typeof reminderPlan>) => r.filter((x) => x.bb);

describe("reminderPlan", () => {
  it("does nothing for the example store", () => {
    const s = state([{ name: "Beans", bb: "2027-06-01" }]);
    s.example = true;
    expect(reminderPlan(s, "2027-01-01")).toEqual([]);
  });

  it("reminds 30 days before a best-before date, grouping items with the same date", () => {
    const r = dated(reminderPlan(state([{ name: "Beans", bb: "2027-06-01" }, { name: "Rice", bb: "2027-06-01" }, { name: "Oats", bb: "2027-07-01" }]), "2027-01-01"));
    expect(r.map((x) => x.day)).toEqual(["2027-05-02", "2027-06-01"]);
    expect(r[0].body).toMatch(/^Beans and Rice .* reach best before in 30 days/);
    expect(r[1].body).toMatch(/^Oats .* reaches/);
  });

  it("brings a reminder forward to tomorrow when the warning day has passed, and skips past dates", () => {
    const r = dated(reminderPlan(state([{ name: "Beans", bb: "2027-01-10" }, { name: "Old", bb: "2026-12-01" }, { name: "Undated" }]), "2027-01-01"));
    expect(r).toHaveLength(1);
    expect(r[0].day).toBe("2027-01-02");
    expect(r[0].body).toContain("in 8 days");
  });

  it("reminds about estimated dates too, and says they are estimates", () => {
    const r = dated(reminderPlan(state([{ name: "Tuna", kind: "fish", added: "2027-01-01" }]), "2027-01-01"));
    expect(r).toEqual([expect.objectContaining({ bb: "2029-01-01", day: "2028-12-02" })]);
    expect(r[0].body).toMatch(/^Tuna in your store probably reaches best before in 30 days \(estimated/);
  });

  it("makes a calendar file with one event per date, and leaves out the kit check", () => {
    const plan = reminderPlan(state([{ name: "Beans, spicy; big", bb: "2027-06-01" }, { name: "Oats", bb: "2027-07-01" }], { kitChecked: "2027-01-01" }), "2027-01-01");
    const ics = useByIcs(plan, new Date("2027-01-01T10:00:00Z"));
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("UID:pantry-prep-useby-20270601@pantry-prep\r\n");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270502\r\n");
    expect(ics).toContain("Beans\\, spicy\\; big");
    expect(ics.split("\r\n").every((l) => l.length <= 75)).toBe(true);
  });

  it("schedules the kit check from the last check", () => {
    const r = reminderPlan(state([], { kitChecked: "2027-01-01" }), "2027-01-05");
    expect(r).toEqual([expect.objectContaining({ id: 1, day: "2027-04-01" })]);
  });

  it("reminds about the next three rotation nights, on the first Sunday unless another day is picked", () => {
    const r = reminderPlan(state([{ name: "Beans", bb: "2030-01-01" }]), "2027-01-01").filter((x) => x.title === "Rotation night");
    expect(r.map((x) => x.day)).toEqual(["2027-01-03", "2027-02-07", "2027-03-07"]);
    const fri = reminderPlan(state([{ name: "Beans", bb: "2030-01-01" }], { rotationDay: 5 }), "2027-01-01").filter((x) => x.title === "Rotation night");
    // 1 Jan 2027 is itself the first Friday, and today, so the next reminder is February.
    expect(fri[0].day).toBe("2027-02-05");
  });

  it("gives each date a stable id and caps the count", () => {
    const items = Array.from({ length: 60 }, (_, i) => ({ name: "x" + i, bb: `2028-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}` }));
    const a = reminderPlan(state(items), "2027-01-01");
    const b = reminderPlan(state(items), "2027-01-01");
    expect(a.length).toBeLessThanOrEqual(MAX_REMINDERS);
    expect(a.map((x) => x.id)).toEqual(b.map((x) => x.id));
    expect(new Set(a.map((x) => x.id)).size).toBe(a.length);
  });
});
