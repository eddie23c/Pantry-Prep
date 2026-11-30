import { describe, expect, it } from "vitest";
import type { AppState } from "./calc";
import { rescanDiff, planCount } from "./rescan";
import { decodeShare, encodeShare, mergeStores, shareCodeIn, shareLink, stampChanges } from "./share";
import { fromCat } from "./storage";
import { normalise } from "./scanResult";
import { parseWarnings, warningAdvice } from "./alerts";

const house = { adults: 2, children: 0, pets: 0, days: 3 };
const state = (items: AppState["items"], extra: Partial<AppState> = {}): AppState =>
  ({ house, example: false, items, picked: [], kit: {}, allergies: [], diet: "none", onboarded: true, ...extra });

describe("household sharing", () => {
  it("stamps changed items and records removals", () => {
    const a = fromCat("tuna", 2), b = fromCat("oats", 1);
    const prev = state([a, b]), next = structuredClone(prev);
    next.items[0].count = 1;
    next.items = next.items.filter((x) => x.uid !== b.uid);
    stampChanges(prev, next, 1000);
    expect(next.items[0].upd).toBe(1000);
    expect(next.tomb).toEqual({ ["i:" + b.uid]: 1000 });
  });

  it("merges: newer change wins, removals travel, both sides' new food stays", () => {
    const tuna = { ...fromCat("tuna", 3), upd: 100 }, oats = { ...fromCat("oats", 1), upd: 100 };
    const mine = state([tuna, oats, { ...fromCat("pasta", 1), upd: 300 }]);
    // Partner ate a tin of tuna (newer) and used up the oats.
    const theirs = state([{ ...tuna, count: 2, upd: 200 }, { ...fromCat("peaches", 1), upd: 200 }], { tomb: { ["i:" + oats.uid]: 200 } });
    const { state: out, stats } = mergeStores(mine, theirs);
    expect(out.items.find((x) => x.uid === tuna.uid)?.count).toBe(2);
    expect(out.items.some((x) => x.uid === oats.uid)).toBe(false);
    expect(out.items.some((x) => x.name === "Dried pasta")).toBe(true);
    expect(out.items.some((x) => x.name === "Peach slices in juice")).toBe(true);
    expect(stats).toEqual({ added: 1, updated: 1, removed: 1 });
  });

  it("keeps my newer change over their older one, and an item re-added after removal", () => {
    const tuna = { ...fromCat("tuna", 5), upd: 500 };
    const { state: out } = mergeStores(state([tuna]), state([{ ...tuna, count: 1, upd: 100 }], { tomb: { ["i:" + tuna.uid]: 50 } }));
    expect(out.items[0].count).toBe(5);
  });

  it("takes the newer household settings", () => {
    const { state: out } = mergeStores(state([], { setUpd: 1 }), state([], { house: { ...house, adults: 4 }, setUpd: 2 }));
    expect(out.house.adults).toBe(4);
  });

  it("round-trips through a link, leaving out this phone's own bits", async () => {
    const s = state([fromCat("tuna", 2)], { me: "Sam", coveredSince: "2026-11-01" });
    const code = await encodeShare(s, "Sam", 42);
    const link = shareLink("https://example.test/app/#privacy", code);
    expect(link.startsWith("https://example.test/app/#share=")).toBe(true);
    const back = await decodeShare(shareCodeIn(new URL(link).hash)!);
    expect(back?.from).toBe("Sam");
    expect(back?.at).toBe(42);
    expect(back?.state.items[0].name).toBe("Tuna chunks");
    expect(back?.state.coveredSince).toBeUndefined();
    expect(back?.state.me).toBeUndefined();
  });

  it("rejects a damaged link", async () => {
    expect(await decodeShare("zAAAA")).toBeNull();
    expect(shareCodeIn("#share=<script>")).toBeNull();
  });
});

describe("quick re-scan", () => {
  const scan = (food: object[]) => normalise({ food });
  it("finds what's gone, new and changed", () => {
    const tuna = fromCat("tuna", 3), beans = fromCat("bakedbeans", 2), water = fromCat("water5", 2);
    const d = rescanDiff([tuna, beans, water], scan([{ id: "tuna", count: 1 }, { id: "bakedbeans", count: 2 }, { id: "peaches", count: 1 }]), (it) => it.group !== "water");
    expect(d.gone.map((x) => x.name)).toEqual([]);
    expect(d.changed.map((c) => [c.name, c.had, c.seen])).toEqual([["Tuna chunks", 3, 1]]);
    expect(d.added.map((a) => a.name)).toEqual(["Peach slices in juice"]);
    expect(d.same).toBe(1);
    const all = rescanDiff([tuna, beans, water], scan([{ id: "tuna", count: 3 }]));
    expect(all.gone.map((x) => x.name)).toEqual(["Baked beans", "Bottled water"]);
  });
  it("takes used packs off the earliest-dated rows first", () => {
    const old = { ...fromCat("tuna", 2), bb: "2027-01-01" }, fresh = { ...fromCat("tuna", 2), bb: "2028-01-01" };
    const d = rescanDiff([fresh, old], scan([{ id: "tuna", count: 1 }]));
    const plan = planCount(d.changed[0]);
    expect(plan.eaten.map((e) => [e.item.bb, e.count])).toEqual([["2027-01-01", 2], ["2028-01-01", 1]]);
  });
  it("adds up two stacks of the same product", () => {
    const d = rescanDiff([fromCat("tuna", 4)], scan([{ id: "tuna", count: 2 }, { id: "tuna", count: 2 }]));
    expect(d.same).toBe(1);
  });
});

describe("Met Office warnings", () => {
  const xml = `<?xml version="1.0"?><rss><channel><title>Warnings</title>
    <item><title>Yellow warning of wind affecting London &amp; South East England</title>
    <link>https://weather.metoffice.gov.uk/warnings-and-advice/uk-warnings#?date=2026-12-01</link>
    <description><![CDATA[Strong winds may cause <b>disruption</b>.]]></description></item>
    <item><title>Amber warning of snow</title><link>https://evil.example/x</link><description>Snow</description></item>
  </channel></rss>`;
  it("reads each warning, its level and a Met Office link", () => {
    const w = parseWarnings(xml);
    expect(w).toHaveLength(2);
    expect(w[0]).toMatchObject({ title: "Yellow warning of wind affecting London & South East England", level: "yellow", text: "Strong winds may cause disruption ." });
    expect(w[1].link).toBe("https://weather.metoffice.gov.uk/warnings-and-advice/uk-warnings");
  });
  it("suggests kit to check for the weather", () => {
    expect(warningAdvice("Amber warning of snow").kit).toContain("warmth");
    expect(warningAdvice("Yellow warning of wind").kit).toContain("torch");
  });
  it("copes with an empty feed", () => {
    expect(parseWarnings("<rss><channel></channel></rss>")).toEqual([]);
  });
});
