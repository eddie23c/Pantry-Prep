import { useState } from "react";
import * as C from "../calc";
import { LINKS } from "../data";
import { checkReminderIcs, expiring, formatDate, kitCheckDue, nextCheck, todayIso, useBy } from "../dates";
import { buildPrintFile } from "../print";
import { pickedRecipes, plural, sortedRecipes } from "./common";
import { openPrintable, saveFile } from "./files";
import { useApp } from "./appState";
import { reminderPlan, useByIcs } from "../native/reminders";
import { isNativeApp } from "../native/platform";

export function BabyRow() {
  const { state, update } = useApp();
  return (
    <label className="set-row toggle-row" htmlFor="baby-toggle">
      <span className="row-main"><span className="t">Baby or toddler at home</span><span className="s">Adds formula, nappies and wipes to your kit</span></span>
      <input type="checkbox" id="baby-toggle" checked={!!state.baby} onChange={(e) => { const on = e.target.checked; update((s) => { if (on) s.baby = true; else delete s.baby; }); }} />
    </label>
  );
}

function KitCard() {
  const { state, update, openSheet, toast } = useApp();
  const done = C.kitDone(state), kit = C.kitFor(state);
  const today = todayIso(), due = kitCheckDue(state.kitChecked, today), next = nextCheck(state.kitChecked, today);
  const [calStatus, setCalStatus] = useState("");
  return (
    <div className="card">
      <div className="card-head"><h2>Be Ready kit</h2><span className="small muted num">{done} of {kit.length}</span></div>
      <p className="small muted">From the UK Government checklist. Items tick themselves when your store covers them or a photo shows them. Tick the rest by hand.</p>
      <div className="bar"><i style={{ width: `${(done / kit.length * 100).toFixed(1)}%`, background: "var(--brand)" }} /></div>
      <ul className="check-list">
        {kit.map((k) => {
          const st = C.kitState(k, state);
          return (
            <li key={k.id}>
              <label htmlFor={`kit-${k.id}`}>
                <input type="checkbox" id={`kit-${k.id}`} checked={!!st} disabled={!!k.auto}
                  onChange={(e) => { const on = e.target.checked; update((s) => { if (on) s.kit[k.id] = "hand"; else delete s.kit[k.id]; }); }} />
                <span>{k.label}{st === "auto" && <span className="tag">From your store</span>}{st === "photo" && <span className="tag tag-photo">Seen in photo</span>}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className={`kit-check${due ? " due" : ""}`}>
        <div className="row-main">
          <span className="t">{state.kitChecked ? `Last checked ${formatDate(state.kitChecked)}` : "Not checked yet"}</span>
          <span className="s">{due ? "Look through your kit every 3 months: test torches and radios, swap old batteries and medicines." : "Next check due in about 3 months."}</span>
        </div>
        <button className={`btn${due ? " primary" : ""}`} id="kit-checked-btn" onClick={() => { update((s) => { s.kitChecked = todayIso(); }); toast("Kit check saved"); }}>I checked it today</button>
      </div>
      <button className="btn block" id="calendar-btn" onClick={() => {
        saveFile("pantry-prep-check.ics", checkReminderIcs(next), "text/calendar").then(
          () => setCalStatus(`Open the file to add a reminder for ${formatDate(next)} to your calendar.`),
          () => setCalStatus("The reminder could not be saved here."));
      }}>Add next check to my calendar</button>
      <p className="status" aria-live="polite">{calStatus}</p>
      <button className="btn block" onClick={() => openSheet({ kind: "add", mode: "scan" })}>Photograph my kit</button>
    </div>
  );
}

/** Use-and-replace reminders: automatic on iPhone, a calendar file on the web (no server needed). */
function UseByCard() {
  const { state, go } = useApp();
  const [status, setStatus] = useState("");
  const today = todayIso();
  const tracked = state.items.filter((it) => useBy(it));
  const undated = state.items.length - tracked.length;
  const estimated = tracked.filter((it) => useBy(it)!.estimated).length;
  const plan = reminderPlan(state, today).filter((r) => r.bb);
  const e = expiring(state.items, today), now = e.expired.length + e.soon.length;
  return (
    <div className="card" id="useby-card">
      <div className="card-head"><h2>Use-by reminders</h2><span className="small muted num">{plural(tracked.length, "item", "items")} tracked</span></div>
      <p className="small muted">
        We remind you 30 days before each best-before date, so you can eat it in a normal meal and buy a fresh one.
        {estimated ? ` ${plural(estimated, "item has", "items have")} no date, so we estimate from the kind of food and when you added it.` : ""}
        {undated ? ` ${plural(undated, "item has", "items have")} no date or estimate yet: open it in the Store tab to add one.` : ""}
      </p>
      {now > 0 && <button className="btn block" onClick={() => { go("home"); setTimeout(() => document.getElementById("use-soon")?.scrollIntoView({ block: "start" }), 50); }}>See {plural(now, "item", "items")} to use now</button>}
      {isNativeApp() ? (
        <p className="small">{plan.length ? `Your phone will remind you. Next: ${formatDate(plan[0].day)}.` : "Nothing to remind you about yet."}</p>
      ) : (
        <>
          <button className="btn block" id="useby-cal-btn" disabled={state.example || !plan.length} onClick={() => {
            saveFile("pantry-prep-use-by.ics", useByIcs(plan), "text/calendar").then(
              () => setStatus(`Open the file to add ${plural(plan.length, "reminder", "reminders")} to your calendar, starting ${formatDate(plan[0].day)}. Add it again after you add food, and the dates update.`),
              () => setStatus("The reminders could not be saved here."));
          }}>Add use-by reminders to my calendar</button>
          <p className="status" aria-live="polite">{status}</p>
        </>
      )}
    </div>
  );
}

export function Prepare() {
  const { state, update, openSheet } = useApp();
  const [dlStatus, setDlStatus] = useState("");
  const picked = pickedRecipes(state);
  const ready = sortedRecipes(state).filter((x) => x.s.ready).map((x) => x.r);
  const cards = picked.length ? picked : ready;

  return (
    <>
      <div className="card" id="print-card">
        <div className="card-head"><h2>Emergency pack to print</h2><span className="small muted num">{cards.length} recipe {cards.length === 1 ? "card" : "cards"}</span></div>
        <p className="small muted">One tap makes your stock list, a {state.house.days}-day meal plan, recipe cards, your kit checklist and useful phone numbers, on A4. Print it and keep it in a sleeve with your food, for when phones are down.</p>
        <button className="btn primary block" id="download-btn" onClick={async () => {
          setDlStatus("Preparing your pack…");
          setDlStatus(await openPrintable(buildPrintFile(state, new URL("./", location.href).href, new Date(), cards)));
        }}>Print my emergency pack</button>
        <p className="small muted">{picked.length ? `Cards: the ${plural(picked.length, "recipe", "recipes")} you picked.` : ready.length ? `Cards: every recipe you can make now (${ready.length}).` : "No recipe cards yet: add a few more basics, or pick recipes from the Recipes tab."}</p>
        {picked.length > 0 && (
          <details>
            <summary className="small">Your picked recipes</summary>
            <div className="rows">
              {picked.map((r) => (
                <div className="row-item" key={r.id}>
                  <div className="dot" style={{ background: "var(--brand-soft)", color: "var(--brand)" }}>{r.serves}</div>
                  <div className="row-main"><span className="t">{r.title}</span><span className="s">Serves {r.serves} · {r.cook ? "Camping stove" : "No cooking"}</span></div>
                  <button className="link-btn" onClick={() => openSheet({ kind: "recipe", id: r.id })}>View</button>
                </div>
              ))}
            </div>
            <button className="btn block" onClick={() => { update((s) => { s.picked = []; }); setDlStatus("Cleared. Cards will use every recipe you can make."); }}>Use every recipe I can make instead</button>
          </details>
        )}
        <p className="status" aria-live="polite">{dlStatus}</p>
      </div>

      <UseByCard />
      <KitCard />

      <div className="card">
        <div className="card-head"><h2>Official guidance</h2></div>
        <ul className="links">
          {LINKS.map(([url, title, note]) => <li key={url}><a href={url} target="_blank" rel="noopener">{title} ↗</a><span className="small muted">{note}</span></li>)}
        </ul>
        <p className="small muted">Links checked 26 November 2026.</p>
      </div>

      <p className="small muted disclaimer">Pantry Prep gives general guidance, not medical or dietary advice. Check allergens on packs and follow official emergency advice first.</p>
    </>
  );
}
