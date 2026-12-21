import { describe, expect, it } from "vitest";
import type { AppState } from "./calc";
import { backupDue, markBackedUp, mergeBackup, readBackup, replaceWithBackup, snoozeBackup, storeSig, toBackupText } from "./backup";
import { defaultState, fromCat } from "./storage";

let n0 = 0;
function real(n = 6): AppState {
  const s = defaultState();
  s.example = false;
  s.onboarded = true;
  s.items = Array.from({ length: n }, () => fromCat("bakedbeans", ++n0));
  return s;
}

describe("backup file", () => {
  it("round-trips a store, minus this phone's backup bookkeeping", () => {
    const s = real();
    s.allergies = ["milk"];
    s.kitChecked = "2026-11-01";
    markBackedUp(s, "2026-11-20");
    const back = readBackup(toBackupText(s, new Date("2026-11-30T10:00:00Z")))!;
    expect(back.savedOn).toBe("2026-11-30");
    expect(back.state.items).toEqual(s.items);
    expect(back.state.allergies).toEqual(["milk"]);
    expect(back.state.kitChecked).toBe("2026-11-01");
    expect(back.state.backedUp).toBeUndefined();
    expect(back.state.backupSig).toBeUndefined();
  });
  it("rejects other files", () => {
    expect(readBackup("{}")).toBeNull();
    expect(readBackup("nope")).toBeNull();
    expect(readBackup(JSON.stringify({ format: "pantry-prep-backup", state: { items: "x" } }))).toBeNull();
  });
});

describe("backup reminder", () => {
  it("waits for a real store with a few items", () => {
    expect(backupDue(defaultState(), "2026-11-30")).toBeNull();
    expect(backupDue(real(2), "2026-11-30")).toBeNull();
    expect(backupDue(real(5), "2026-11-30")).toBe("first");
  });
  it("comes back a month after the last backup, only if the store changed", () => {
    const s = real();
    markBackedUp(s, "2026-10-01");
    expect(backupDue(s, "2026-11-30")).toBeNull();
    s.items[0].count = 4;
    expect(backupDue(s, "2026-10-20")).toBeNull();
    expect(backupDue(s, "2026-11-30")).toBe("stale");
  });
  it("can be snoozed for two weeks", () => {
    const s = real();
    snoozeBackup(s, "2026-11-30");
    expect(backupDue(s, "2026-12-13")).toBeNull();
    expect(backupDue(s, "2026-12-14")).toBe("first");
  });
  it("notices a change in count, date or household", () => {
    const s = real(), a = storeSig(s);
    s.items[1].bb = "2028-01-01";
    expect(storeSig(s)).not.toBe(a);
  });
});

describe("merge", () => {
  it("adds the backup's items without doubling up or removing anything", () => {
    const mine = real(2), file = real(3);
    file.items.push(structuredClone(mine.items[0]));
    const { state, added } = mergeBackup(mine, file);
    expect(added).toBe(3);
    expect(state.items).toHaveLength(5);
    expect(mergeBackup(state, file).added).toBe(0);
  });
  it("skips items that match exactly under another id, so restoring twice is safe", () => {
    const mine = real(0);
    mine.items = [{ ...fromCat("tuna", 2), bb: "2028-01-01" }];
    const file = real(0);
    file.items = [{ ...fromCat("tuna", 2), bb: "2028-01-01" }, { ...fromCat("tuna", 2), bb: "2028-06-01" }];
    expect(mergeBackup(mine, file).added).toBe(1);
  });
  it("keeps this phone's household and joins kit, allergies and restock", () => {
    const mine = real(1), file = real(1);
    mine.house.adults = 1;
    file.house.adults = 4;
    mine.kit = { torch: "hand" };
    file.kit = { radio: "photo", torch: "photo" };
    mine.allergies = ["milk"];
    file.allergies = ["peanuts"];
    file.restock = [fromCat("ricepouch", 1)];
    const { state } = mergeBackup(mine, file);
    expect(state.house.adults).toBe(1);
    expect(state.kit).toEqual({ torch: "hand", radio: "photo" });
    expect(state.allergies.sort()).toEqual(["milk", "peanuts"]);
    expect(state.restock).toHaveLength(1);
  });
  it("on a new phone with the example store, takes the backup as it is", () => {
    const mine = defaultState(), file = real(3);
    file.house.adults = 4;
    file.diet = "vegan";
    file.baby = true;
    const { state, added } = mergeBackup(mine, file);
    expect(added).toBe(3);
    expect(state.items).toEqual(file.items);
    expect(state.house.adults).toBe(4);
    expect(state.diet).toBe("vegan");
    expect(state.baby).toBe(true);
    expect(state.example).toBe(false);
  });
});

describe("replace", () => {
  it("uses the backup but keeps this phone's backup bookkeeping", () => {
    const mine = real(1);
    markBackedUp(mine, "2026-11-01");
    const file = real(4);
    const out = replaceWithBackup(mine, file);
    expect(out.items).toEqual(file.items);
    expect(out.backedUp).toBe("2026-11-01");
  });
});
