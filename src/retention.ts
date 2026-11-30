// Things that bring people back to keep their store fresh: a monthly rotation night with a dinner
// from food near its date, a fully-stocked streak, a tally of food saved from the bin, and
// seasonal prompts. Pure functions, tested in retention.test.ts.
import { daysCovered, eatUp, recipeStatus, type AppState, type StoreItem } from "./calc";
import { RECIPES, type Recipe } from "./data";
import { addDays, daysBetween, isIsoDate, useBy } from "./dates";

/** The UK Government Be Ready minimum. Below this the app nudges, whatever the household's own goal. */
export const MIN_DAYS = 3;

// ---------- Rotation night ----------

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Rotation night is the first of this weekday in each month. Sunday unless the person picks another. */
export const DEFAULT_ROTATION_DAY = 0;
/** Food within this many days of its date is worth cooking on rotation night. */
export const ROTATION_WINDOW = 45;

function weekday(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The first `day` (0 = Sunday) of the month that `iso` falls in. */
export function firstWeekdayOfMonth(iso: string, day: number): string {
  const first = iso.slice(0, 8) + "01";
  return addDays(first, (day - weekday(first) + 7) % 7);
}

/** The next rotation night on or after today. */
export function nextRotationNight(today: string, day = DEFAULT_ROTATION_DAY): string {
  const here = firstWeekdayOfMonth(today, day);
  if (here >= today) return here;
  const [y, m] = today.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return firstWeekdayOfMonth(next, day);
}

/** The next `n` rotation nights, starting on or after today. */
export function rotationNights(today: string, day: number, n: number): string[] {
  const out: string[] = [];
  let from = today;
  while (out.length < n) {
    const night = nextRotationNight(from, day);
    out.push(night);
    from = addDays(night, 1);
  }
  return out;
}

export interface RotationDinner {
  recipe: Recipe;
  /** Store items near their date that this dinner uses up, soonest first. */
  uses: StoreItem[];
}

/** Items to eat soonest: within ROTATION_WINDOW days of their date (or past it), soonest first. */
export function nearDate(items: StoreItem[], today: string, window = ROTATION_WINDOW): StoreItem[] {
  return items
    .map((item) => ({ item, u: useBy(item) }))
    .filter((x) => x.u && daysBetween(today, x.u.date) <= window)
    .sort((a, b) => (a.u!.date < b.u!.date ? -1 : a.u!.date > b.u!.date ? 1 : 0))
    .map((x) => x.item);
}

/**
 * The dinner that uses up the most food near its date, from recipes the store can make now.
 * `suits` lets the caller hide recipes that clash with allergies or diet.
 */
export function rotationDinner(state: AppState, today: string, suits: (r: Recipe) => boolean = () => true): RotationDinner | null {
  const near = nearDate(state.items, today);
  if (!near.length) return null;
  let best: { d: RotationDinner; score: number } | null = null;
  for (const recipe of RECIPES) {
    if (!suits(recipe) || !recipeStatus(recipe, state.items).ready) continue;
    const uses: StoreItem[] = [];
    let score = 0;
    for (const ing of recipe.ings) {
      const hit = near.find((it) => it.kind && ing.k.includes(it.kind) && !uses.includes(it));
      if (!hit) continue;
      uses.push(hit);
      // Sooner dates count for more, so the dinner rescues what would be lost first.
      score += 10 - Math.min(9, Math.max(0, Math.floor(daysBetween(today, useBy(hit)!.date) / 7)));
    }
    if (!uses.length) continue;
    // No cooking wins a tie: it works during a power cut too.
    if (!recipe.cook) score += 0.5;
    if (!best || score > best.score) best = { d: { recipe, uses: near.filter((n) => uses.includes(n)) }, score };
  }
  return best ? best.d : null;
}

// ---------- Fully stocked streak ----------

export type CoverEvent = "dropped" | "restored" | { milestone: number } | null;
export const MILESTONES = [7, 30, 90, 180, 365];

/** Whole days the store has been at or above the household's goal, or 0. */
export function streakDays(state: AppState, today: string): number {
  return state.coveredSince && isIsoDate(state.coveredSince) ? Math.max(0, daysBetween(state.coveredSince, today)) : 0;
}

/**
 * Keeps the streak up to date after any change, and says what happened.
 * The example store never counts. Edits `next` in place.
 */
export function trackCover(prev: AppState, next: AppState, today: string): CoverEvent {
  if (next.example) {
    delete next.coveredSince;
    return null;
  }
  const now = daysCovered(next).days, before = prev.example ? 0 : daysCovered(prev).days;
  const full = now >= next.house.days && now > 0;
  if (full && !next.coveredSince) next.coveredSince = today;
  if (!full && next.coveredSince) {
    next.bestStreak = Math.max(next.bestStreak || 0, streakDays(next, today));
    delete next.coveredSince;
    delete next.cheered;
  }
  if (!prev.example && before >= MIN_DAYS && now < MIN_DAYS && next.items.length) return "dropped";
  if (before < MIN_DAYS && now >= MIN_DAYS && !prev.example) return "restored";
  const streak = streakDays(next, today);
  if (streak > (next.bestStreak || 0)) next.bestStreak = streak;
  const hit = [...MILESTONES].reverse().find((m) => streak >= m);
  if (!hit || hit <= (next.cheered || 0)) return null;
  next.cheered = hit;
  return { milestone: hit };
}

/** "1 month", "3 weeks", "12 days". */
export function streakPhrase(days: number): string {
  if (days >= 365) return `${Math.floor(days / 365)} ${days >= 730 ? "years" : "year"}`;
  if (days >= 60) return `${Math.floor(days / 30)} months`;
  if (days >= 30) return "1 month";
  if (days >= 14) return `${Math.floor(days / 7)} weeks`;
  return `${days} ${days === 1 ? "day" : "days"}`;
}

// ---------- Saved from the bin ----------

/**
 * Typical UK supermarket price of one pack, in pence, by kind of food (own-brand to mid-range, 2026).
 * Approximate: it only feeds the "saved from the bin" tally.
 */
export const PRICE_P: Record<string, number> = {
  fish: 120, meat: 220, beans: 90, pulses: 75, veg: 65, tomatoes: 60, potatoes: 60, fruit: 110, soup: 110,
  driedfruit: 180, nuts: 250, nutbutter: 220, crackers: 120, oats: 160, cereal: 200, wraps: 130, pasta: 90, rice: 130,
  noodles: 60, milk: 110, pudding: 90, oil: 450, honey: 250, snack: 180, water: 90, juice: 130,
};
export const PRICE_DEFAULT_P = 120;

export function packPriceP(it: Pick<StoreItem, "kind">): number {
  return (it.kind && PRICE_P[it.kind]) || PRICE_DEFAULT_P;
}

export interface SavedEntry {
  /** The store item's id, so the same pack is never counted twice (also across shared phones). */
  uid: string;
  /** Pence. */
  p: number;
  /** Day it was eaten, "YYYY-MM-DD". */
  d: string;
}

/** Counts an item eaten before its date (real or estimated) as food saved from the bin. Edits `s`. */
export function recordSaved(s: AppState, it: StoreItem, today: string): boolean {
  const u = useBy(it);
  if (!u || daysBetween(today, u.date) < 0) return false;
  if (s.saved?.some((x) => x.uid === it.uid)) return false;
  s.saved = [...(s.saved || []), { uid: it.uid, p: packPriceP(it) * it.count, d: today }].slice(-500);
  return true;
}

/** Undo for recordSaved. */
export function unrecordSaved(s: AppState, uid: string) {
  if (!s.saved) return;
  s.saved = s.saved.filter((x) => x.uid !== uid);
  if (!s.saved.length) delete s.saved;
}

export function savedTotals(saved: SavedEntry[] | undefined, today: string) {
  const list = saved || [];
  const sum = (xs: SavedEntry[]) => xs.reduce((n, x) => n + x.p, 0);
  return {
    totalP: sum(list),
    yearP: sum(list.filter((x) => x.d.slice(0, 4) === today.slice(0, 4))),
    monthP: sum(list.filter((x) => x.d.slice(0, 7) === today.slice(0, 7))),
    packs: list.length,
  };
}

/** "£12.40". */
export const pounds = (p: number) => `£${(p / 100).toFixed(2)}`;

// ---------- Seasonal prompts ----------

export interface Season {
  id: "winter" | "spring" | "summer" | "autumn";
  title: string;
  why: string;
  /** Short checks for this time of year. */
  tips: string[];
  /** Be Ready kit items worth checking now. */
  kit: string[];
  link: [url: string, label: string];
}

const SEASONS: Season[] = [
  {
    id: "winter", title: "Winter storms and power cuts",
    why: "Storms, snow and ice bring most UK power cuts, and frozen pipes can cut off water.",
    tips: ["Test your torch and radio, and charge the power bank.", "Keep blankets and warm layers with your kit.", "Pick a few no-cook meals in case the power goes.", "Know where your stopcock is, in case a pipe bursts."],
    kit: ["torch", "radio", "powerbank", "warmth"],
    link: ["https://beready.campaign.gov.uk/be-ready-for-emergencies/", "Be Ready: get ready for emergencies"],
  },
  {
    id: "spring", title: "Spring check and flooding",
    why: "Spring is a good time for a full check after winter, and heavy rain can still flood homes.",
    tips: ["Eat and replace anything that went near its date over winter.", "Swap batteries that are more than a year old.", "Check whether your home is at risk of flooding."],
    kit: ["batteries", "firstaid", "documents"],
    link: ["https://www.gov.uk/check-long-term-flood-risk", "GOV.UK: check your flood risk"],
  },
  {
    id: "summer", title: "Heat and water",
    why: "Hot spells raise water use, and supplies can be cut or restricted in a drought.",
    tips: ["Top up bottled water: 3 litres per person per day, more in a heatwave.", "Keep water somewhere cool and dark, away from sunlight.", "Store food away from heat: a warm cupboard shortens its life."],
    kit: ["water", "firstaid", "medication"],
    link: ["https://beready.campaign.gov.uk/be-informed-about-hazards/water-supply-interruptions-or-outages/", "Be Ready: water supply interruptions"],
  },
  {
    id: "autumn", title: "Storm season is starting",
    why: "Named storms usually start in autumn, with wind, flooding and power cuts.",
    tips: ["Charge the power bank and check your torch works.", "Put copies of key documents in a waterproof bag.", "Sign up for free flood warnings if you live near a river or the coast."],
    kit: ["torch", "powerbank", "documents", "cash"],
    link: ["https://www.gov.uk/sign-up-for-flood-warnings", "GOV.UK: sign up for flood warnings"],
  },
];

export function seasonFor(today: string): Season {
  const m = Number(today.slice(5, 7));
  const id = m === 12 || m <= 2 ? "winter" : m <= 5 ? "spring" : m <= 8 ? "summer" : "autumn";
  return SEASONS.find((s) => s.id === id)!;
}

// ---------- Using food up ----------

/**
 * Some packs of an item were eaten: take them off the store, put them on the restock list, and
 * count them as saved if they were eaten before their date. Edits `s`.
 */
export function useSome(s: AppState, uid: string, n: number, today: string, newUid: () => string) {
  const it = s.items.find((x) => x.uid === uid);
  if (!it || n <= 0) return;
  if (n >= it.count) {
    recordSaved(s, it, today);
    eatUp(s, uid);
    return;
  }
  recordSaved(s, { ...it, uid: `${it.uid}~${today}~${n}`, count: n }, today);
  it.count -= n;
  const line = { ...it, uid: newUid(), count: n };
  delete line.bb;
  delete line.added;
  const same = s.restock?.find((r) => (r.cat ? r.cat === it.cat : r.name === it.name));
  if (same) same.count += n;
  else s.restock = [...(s.restock || []), line];
}

// ---------- Calendar ----------

/** A repeating calendar event (.ics) for rotation night, the first `day` of every month, alerting at 5 pm. */
export function rotationIcs(day: number, today: string, stamp: Date = new Date()): string {
  const start = nextRotationNight(today, day).replace(/-/g, "");
  const end = addDays(nextRotationNight(today, day), 1).replace(/-/g, "");
  const utc = stamp.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const by = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][day];
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Pantry Prep//Rotation night//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    "UID:pantry-prep-rotation-night@pantry-prep",
    `DTSTAMP:${utc}`,
    `DTSTART;VALUE=DATE:${start}`,
    `DTEND;VALUE=DATE:${end}`,
    `RRULE:FREQ=MONTHLY;BYDAY=1${by}`,
    "SUMMARY:Pantry Prep rotation night",
    "DESCRIPTION:Cook one dinner from your emergency store using food near its date\\, then buy fresh to replace it. Open Pantry Prep for tonight's suggestion.",
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Rotation night: cook from your store", "TRIGGER:PT17H", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}
