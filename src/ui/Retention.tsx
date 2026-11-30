// Reasons to come back: rotation night, the fully-stocked streak and low-store nudge, food saved
// from the bin, seasonal prompts with Met Office warnings, and the one-tap restock basket.
import { useEffect, useState } from "react";
import * as C from "../calc";
import { REGIONS, WARNINGS_PAGE, warningAdvice, type Warning } from "../alerts";
import { KIT } from "../data";
import { daysBetween, formatDate, todayIso, useBy } from "../dates";
import {
  DEFAULT_ROTATION_DAY, MIN_DAYS, nextRotationNight, pounds, rotationDinner, rotationIcs, savedTotals, seasonFor,
  streakDays, streakPhrase, useSome, WEEKDAYS,
} from "../retention";
import { SCAN_URL } from "../scan";
import { uid } from "../storage";
import { GroupDot, plural, whyNot } from "./common";
import { saveFile } from "./files";
import { Sheet } from "./Sheets";
import { useApp } from "./appState";

const weekdayOf = (iso: string) => WEEKDAYS[new Date(iso + "T12:00:00").getDay()];

/** Under the days-covered ring: how long the store has stayed full. */
export function StreakLine() {
  const { state } = useApp();
  if (state.example) return null;
  const n = streakDays(state, todayIso()), best = state.bestStreak || 0;
  if (!state.coveredSince) return best ? <p className="streak-line small" id="streak">Best run fully stocked: {streakPhrase(best)}. Top up to start a new one.</p> : null;
  return (
    <p className="streak-line small" id="streak">
      <span className="streak-flame" aria-hidden="true">●</span>
      {n ? <>Fully stocked for <b>{streakPhrase(n)}</b></> : <>Fully stocked from today</>}
      {best > n ? <span className="muted"> · best {streakPhrase(best)}</span> : null}
    </p>
  );
}

/** A banner when the store is below the government's 3-day minimum, with the quickest fix. */
export function LowNudge() {
  const { state, openSheet } = useApp();
  if (state.example || !state.items.length) return null;
  const d = C.daysCovered(state);
  if (d.days >= MIN_DAYS) return null;
  const shop = C.shoppingList(state).length + (state.restock?.length || 0);
  return (
    <div className="banner nudge" id="low-nudge" role="note">
      <b>Your store is down to {d.days.toFixed(1)} days.</b>
      <span className="small">UK advice is at least {MIN_DAYS} days of food and water. Your {d.limiter} runs out first.{shop ? " The Top up list below gets you back." : ""}</span>
      {!!state.restock?.length && <button className="btn small-btn" onClick={() => openSheet({ kind: "basket" })}>Restock what you used</button>}
    </div>
  );
}

/** One-off messages when the store drops below 3 days, gets back, or reaches a streak milestone. */
export function useCoverToasts() {
  const { state, update, takeCoverEvent, toast, openSheet } = useApp();
  // Once per visit: a no-op change, so a streak milestone reached while the app was closed is celebrated.
  useEffect(() => { update(() => {}); }, [update]);
  useEffect(() => {
    const e = takeCoverEvent();
    if (!e) return;
    if (e === "dropped") toast(`Your store is below ${MIN_DAYS} days now`, state.restock?.length ? { label: "Restock", run: () => openSheet({ kind: "basket" }) } : undefined);
    else if (e === "restored") toast(`Back to ${MIN_DAYS}+ days. Nice work`);
    else toast(`Fully stocked for ${streakPhrase(e.milestone)} in a row`);
  }, [state, takeCoverEvent, toast, openSheet]);
}

/** Dashboard card: the next rotation night and the dinner that uses food closest to its date. */
export function RotationCard() {
  const { state, update, toast, openSheet } = useApp();
  if (state.example || !state.items.length) return null;
  const today = todayIso(), day = state.rotationDay ?? DEFAULT_ROTATION_DAY;
  const night = nextRotationNight(today, day), left = daysBetween(today, night);
  const dinner = rotationDinner(state, today, (r) => !whyNot(r, state));
  const when = left === 0 ? "Tonight" : left === 1 ? "Tomorrow" : `${weekdayOf(night)} ${formatDate(night).replace(/ \d{4}$/, "")}`;
  const cooked = () => {
    if (!dinner) return;
    const before = structuredClone(state);
    update((s) => { for (const it of dinner.uses) useSome(s, it.uid, 1, today, uid); });
    toast(`Logged. ${plural(dinner.uses.length, "pack is", "packs are")} on your restock list`, { label: "Undo", run: () => update((s) => { Object.assign(s, structuredClone(before)); }) });
  };
  return (
    <div className="card" id="rotation-card">
      <div className="card-head"><h2>Rotation night</h2><span className={`status-chip st-${left <= 1 ? "warn" : "ok"}`}>{when}</span></div>
      {dinner ? (
        <>
          <p className="small muted">Cook one dinner from your store each month, using food near its date, then buy fresh. Your store stays full and nothing goes to waste.</p>
          <button className="rotation-dinner row-btn" onClick={() => openSheet({ kind: "recipe", id: dinner.recipe.id })}>
            <span className="t">{dinner.recipe.title}</span>
            <span className="s">Uses {dinner.uses.map((it) => it.name.toLowerCase()).join(", ")}{dinner.recipe.cook ? "" : " · no cooking"}</span>
          </button>
          <ul className="rotation-uses">
            {dinner.uses.map((it) => { const u = useBy(it)!; const d = daysBetween(today, u.date); return <li key={it.uid} className="small"><b>{it.name}</b> <span className="muted">{d < 0 ? "past its date" : `${plural(d, "day", "days")} left${u.estimated ? " (estimated)" : ""}`}</span></li>; })}
          </ul>
          <button className={`btn block${left <= 1 ? " primary" : ""}`} id="cooked-btn" onClick={cooked}>We cooked it</button>
        </>
      ) : (
        <p className="small muted">Nothing is near its date yet, so no need to cook from your store this month. We'll suggest a dinner when something is about six weeks from its date.</p>
      )}
    </div>
  );
}

/** Settings card on Prepare: which night, and a repeating calendar reminder. */
export function RotationSettings() {
  const { state, update } = useApp();
  const [status, setStatus] = useState("");
  const day = state.rotationDay ?? DEFAULT_ROTATION_DAY, today = todayIso();
  return (
    <div className="card" id="rotation-settings">
      <div className="card-head"><h2>Rotation night</h2></div>
      <p className="small muted">Once a month, cook a dinner from your store and buy fresh to replace it. We suggest the dinner that uses food closest to its date.</p>
      <label className="set-row" htmlFor="rotation-day">
        <span className="row-main"><span className="t">The first</span><span className="s">Next: {formatDate(nextRotationNight(today, day))}</span></span>
        <select id="rotation-day" value={day} onChange={(e) => { const v = Number(e.target.value); update((s) => { if (v === DEFAULT_ROTATION_DAY) delete s.rotationDay; else s.rotationDay = v; }); }}>
          {WEEKDAYS.map((w, i) => <option key={w} value={i}>{w} of the month</option>)}
        </select>
      </label>
      <button className="btn block" id="rotation-cal-btn" onClick={() => {
        saveFile("pantry-prep-rotation-night.ics", rotationIcs(day, today), "text/calendar").then(
          () => setStatus(`Open the file to add rotation night to your calendar, the first ${WEEKDAYS[day]} of every month.`),
          () => setStatus("The reminder could not be saved here."));
      }}>Add rotation night to my calendar</button>
      <p className="status" aria-live="polite">{status}</p>
    </div>
  );
}

/** Dashboard card: money saved by eating food before its date. */
export function SavedCard() {
  const { state } = useApp();
  const t = savedTotals(state.saved, todayIso());
  if (state.example || !t.packs) return null;
  return (
    <div className="card" id="saved-card">
      <div className="card-head"><h2>Saved from the bin</h2><span className="small muted">{plural(t.packs, "pack", "packs")}</span></div>
      <div className="saved-row">
        <div><span className="big num">{pounds(t.yearP)}</span><span className="small muted">this year</span></div>
        <div><span className="num">{pounds(t.monthP)}</span><span className="small muted">this month</span></div>
      </div>
      <p className="small muted">Food you ate before its date instead of throwing it out. Prices are typical supermarket figures, so this is a rough guide.</p>
    </div>
  );
}

const ALERT_KEY = "pp-alerts";

/** Met Office warnings for the person's region, through the Pantry Prep worker. Cached for 15 minutes. */
function useWarnings(region: string | undefined): Warning[] | null {
  const [w, setW] = useState<Warning[] | null>(null);
  useEffect(() => {
    if (!region || !SCAN_URL) { setW(null); return; }
    try {
      const c = JSON.parse(sessionStorage.getItem(ALERT_KEY) || "null");
      if (c && c.region === region && Date.now() - c.at < 900000) { setW(c.warnings); return; }
    } catch { /* no cache */ }
    let live = true;
    fetch(`${SCAN_URL}/alerts?r=${region}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!live || !d || !Array.isArray(d.warnings)) return;
      setW(d.warnings);
      try { sessionStorage.setItem(ALERT_KEY, JSON.stringify({ region, at: Date.now(), warnings: d.warnings })); } catch { /* storage blocked */ }
    }).catch(() => {});
    return () => { live = false; };
  }, [region]);
  return w;
}

/** Dashboard card: what to check at this time of year, and any live weather warning. */
export function SeasonCard() {
  const { state, update, go } = useApp();
  const s = seasonFor(todayIso());
  const warnings = useWarnings(state.region);
  const top = warnings?.[0];
  const advice = top ? warningAdvice(top.title) : null;
  const kitIds = advice ? advice.kit : s.kit;
  const kit = KIT.filter((k) => kitIds.includes(k.id));
  const missing = kit.filter((k) => !C.kitState(k, state));
  return (
    <div className={`card season${top ? ` alert-${top.level || "yellow"}` : ""}`} id="season-card">
      {top ? (
        <>
          <div className="card-head"><h2>Weather warning</h2><span className={`status-chip st-${top.level === "red" ? "bad" : "warn"}`}>{top.level ? top.level[0].toUpperCase() + top.level.slice(1) : "Warning"}</span></div>
          <p><a href={top.link} target="_blank" rel="noopener"><b>{top.title}</b> ↗</a></p>
          <p className="small">{advice!.tip}</p>
          {warnings!.length > 1 && <p className="small muted">{plural(warnings!.length - 1, "more warning", "more warnings")} for {REGIONS[state.region!]}. <a href={WARNINGS_PAGE} target="_blank" rel="noopener">See all ↗</a></p>}
          <p className="small muted">Source: Met Office.</p>
        </>
      ) : (
        <>
          <div className="card-head"><h2>{s.title}</h2><span className="small muted">This season</span></div>
          <p className="small muted">{s.why}</p>
          <ul className="season-tips">{s.tips.map((t) => <li key={t} className="small">{t}</li>)}</ul>
          <p className="small"><a href={s.link[0]} target="_blank" rel="noopener">{s.link[1]} ↗</a></p>
        </>
      )}
      {missing.length > 0 && <button className="btn block" onClick={() => go("prepare")}>Check your kit: {missing.map((k) => k.label.split(/[,(]/)[0].trim()).join(" · ")}</button>}
      <label className="set-row region-row" htmlFor="region-select">
        <span className="row-main"><span className="t">Weather warnings</span><span className="s">{SCAN_URL ? "Met Office warnings for your area. Only the region is sent." : "Available once photo scanning is set up."}</span></span>
        <select id="region-select" value={state.region || ""} disabled={!SCAN_URL} onChange={(e) => { const v = e.target.value; update((x) => { if (v) x.region = v; else delete x.region; }); }}>
          <option value="">Off</option>
          {Object.entries(REGIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
    </div>
  );
}

// ---------- Restock basket ----------

type Shop = "tesco" | "sainsburys";
const SHOP_NAMES: Record<Shop, string> = { tesco: "Tesco", sainsburys: "Sainsbury's" };
/** Opens the shop's own search for one item. Neither shop lets another app fill a basket. */
const shopUrl = (shop: Shop, term: string) =>
  shop === "tesco" ? `https://www.tesco.com/groceries/en-GB/search?query=${encodeURIComponent(term)}` : `https://www.sainsburys.co.uk/gol-ui/SearchResults/${encodeURIComponent(term)}`;
const term = (r: C.StoreItem) => `${r.name} ${r.pack}`.replace(/(\d)\s+(g|ml|kg|l)\b/gi, "$1$2").trim().toLowerCase();

/** Everything you used, ready to buy again: shop links, copy the list, and log it all as bought in one tap. */
export function BasketSheet() {
  const { state, update, toast, closeSheet } = useApp();
  const [shop, setShop] = useState<Shop>("tesco");
  const [status, setStatus] = useState("");
  const list = state.restock || [];
  const text = list.map((r) => `${r.count} x ${r.name}${r.pack ? ` (${r.pack})` : ""}`).join("\n");
  const n = list.reduce((t, r) => t + r.count, 0);
  return (
    <Sheet title="Restock basket">
      <p className="small muted">What you ate from your store, ready to buy again. Same foods, fresh dates.</p>
      <div className="seg" role="group" aria-label="Shop at">
        {(Object.keys(SHOP_NAMES) as Shop[]).map((s) => <button key={s} aria-pressed={shop === s} className={shop === s ? "on" : ""} onClick={() => setShop(s)}>{SHOP_NAMES[s]}</button>)}
      </div>
      <div className="card">
        {list.length ? (
          <div className="rows" id="basket-list">
            {list.map((r) => (
              <div className="row-item" key={r.uid}>
                <GroupDot group={r.group} tint={16}><span className="num">{r.count}×</span></GroupDot>
                <div className="row-main"><span className="t">{r.name}</span><span className="s">{r.pack || "Replaces what you used"}</span></div>
                <a className="link-btn" href={shopUrl(shop, term(r))} target="_blank" rel="noopener">Find ↗<span className="sr-only"> {r.name} at {SHOP_NAMES[shop]}</span></a>
              </div>
            ))}
          </div>
        ) : <p className="empty-line">Nothing to restock. Tap Used on food you eat and it lands here.</p>}
      </div>
      <button className="btn primary block" id="bought-all-btn" disabled={!list.length} onClick={() => {
        const today = todayIso();
        update((s) => { for (const r of s.restock || []) s.items.push({ ...r, uid: uid(), added: today }); delete s.restock; });
        toast(`Logged ${plural(n, "pack", "packs")} as bought today`);
        closeSheet();
      }}>I bought all {plural(n, "pack", "packs")}</button>
      <button className="btn block" disabled={!text} onClick={() => {
        navigator.clipboard?.writeText(`Pantry Prep restock\n${text}`).then(() => setStatus("List copied. Paste it into a note or a shop's search."), () => setStatus("The list could not be copied here."));
      }}>Copy the list</button>
      <p className="status" aria-live="polite">{status}</p>
      <p className="small muted">{SHOP_NAMES[shop]} doesn't let other apps fill your basket, so each Find opens its search for that item. Dates are estimated from today: add the real ones from the Store tab for exact reminders.</p>
    </Sheet>
  );
}
