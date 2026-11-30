// Settings: the household, diet and app options that are set once, kept apart from the everyday
// Prepare tab (kit, print pack, reminders). Opened from the household button at the top right.
import { useRef, useState } from "react";
import * as C from "../calc";
import type { House } from "../calc";
import { getApiKey, looksLikeKey, SCAN_URL, setApiKey } from "../scan";
import { TesterCard } from "./Compare";
import { fromBackup, toBackup } from "../storage";
import { allergySummary } from "./AllergyPicker";
import { Stepper } from "./common";
import { saveFile } from "./files";
import { BabyRow } from "./Prepare";
import { useApp } from "./appState";

function HouseRow({ k, label, sub }: { k: keyof House; label: string; sub: string }) {
  const { state, update } = useApp();
  const lim = k === "days" ? [1, 30] : [0, 20];
  return (
    <div className="set-row">
      <div className="row-main"><span className="t">{label}</span><span className="s">{sub}</span></div>
      <Stepper value={state.house[k]} less={`Fewer ${label}`} more={`More ${label}`}
        onStep={(d) => update((s) => {
          s.house[k] = Math.min(lim[1], Math.max(lim[0], s.house[k] + d));
          if (C.people(s.house) === 0) s.house.adults = 1;
        })} />
    </div>
  );
}

export function KeyCard() {
  const { toast } = useApp();
  const [key, setKey] = useState(getApiKey);
  const [status, setStatus] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const keyForm = key ? (
    <div className="set-row">
      <div className="row-main"><span className="t">Key saved</span><span className="s num">sk-ant-…{key.slice(-4)}</span></div>
      <button className="btn danger" onClick={() => { setApiKey(""); setKey(""); toast("API key removed from this device"); }}>Remove</button>
    </div>
  ) : (
    <>
      <label className="search" htmlFor="key-input"><input ref={input} id="key-input" type="password" autoComplete="off" spellCheck={false} placeholder="Paste your API key (sk-ant-…)" aria-label="Anthropic API key" /></label>
      <button className="btn primary block" onClick={() => {
        const v = (input.current?.value || "").trim();
        if (!looksLikeKey(v)) { setStatus("That doesn't look like an Anthropic API key. It starts with sk-ant-."); return; }
        setApiKey(v); setKey(v); setStatus(""); toast("Photo scanning now uses your key");
      }}>Save key</button>
      <p className="small muted">Get a key at <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com</a>. Set a monthly spend limit there to stay in control.</p>
    </>
  );
  if (SCAN_URL) {
    return (
      <div className="card" id="key-card">
        <div className="card-head"><h2>Photo scanning</h2><span className="small muted">{key ? "Own key" : "On"}</span></div>
        <p className="small muted">Free during the beta, with a daily allowance per phone. Photos are shrunk on your phone, checked by Claude to find the food, and not kept by Pantry Prep.</p>
        <details open={!!key}>
          <summary className="small">Advanced: use your own Anthropic API key</summary>
          <p className="small muted">For unlimited scans. You pay Anthropic directly, roughly 4 to 6p per scan. The key stays on this device and is sent only to Anthropic.</p>
          {keyForm}
        </details>
        <TesterCard />
        <p className="status" aria-live="polite">{status}</p>
      </div>
    );
  }
  return (
    <div className="card" id="key-card">
      <div className="card-head"><h2>Photo scanning</h2><span className="small muted">{key ? "On" : "Off"}</span></div>
      <p className="small muted">Scanning uses Claude through your own Anthropic API key, so you pay Anthropic directly, roughly 4 to 6p per scan. The key is kept only on this device and is sent only to Anthropic. Photos go to Anthropic for the scan and are not stored by Pantry Prep.</p>
      {keyForm}
      <p className="status" aria-live="polite">{status}</p>
    </div>
  );
}

export function Settings() {
  const { state, replace, openSheet, toast } = useApp();
  const [backupStatus, setBackupStatus] = useState("");
  return (
    <>
      <div className="card">
        <div className="card-head"><h2>Household</h2></div>
        <div>
          <HouseRow k="adults" label="Adults" sub="2,000 kcal a day each" />
          <HouseRow k="children" label="Children" sub="About 1,400 kcal a day each" />
          <HouseRow k="pets" label="Pets" sub="Store their food and water too" />
          <HouseRow k="days" label="Days to cover" sub="UK advice: at least 3" />
          <BabyRow />
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h2>Allergies and diet</h2><button className="link-btn" id="diet-btn" onClick={() => openSheet({ kind: "diet" })}>Change</button></div>
        <p className="small muted">{allergySummary(state)}. Recipes that may not suit you are hidden. Kept on this phone only.</p>
      </div>

      <KeyCard />

      <div className="card">
        <div className="card-head"><h2>Back up your store</h2></div>
        <p className="small muted">Your store is kept only on this device. Save a backup file now and then, so you can restore it on a new phone.</p>
        <button className="btn block" onClick={() => {
          const name = `pantry-prep-backup-${new Date().toISOString().slice(0, 10)}.json`;
          saveFile(name, toBackup(state), "application/json").then(() => setBackupStatus(`Backup saved as ${name}.`), () => setBackupStatus("The backup could not be saved here."));
        }}>Save a backup file</button>
        <label className="btn block file-btn" htmlFor="restore-input">Restore from a backup file
          <input type="file" id="restore-input" accept="application/json,.json" onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const restored = fromBackup(await f.text());
            if (!restored) { setBackupStatus("That file is not a Pantry Prep backup."); return; }
            replace(restored); toast("Store restored from backup");
          }} />
        </label>
        <p className="status" aria-live="polite">{backupStatus}</p>
      </div>

      <div className="card">
        <div className="card-head"><h2>Tell us what you think</h2></div>
        <p className="small muted">Pantry Prep is new. A line about what worked or what didn't helps us fix the right things first.</p>
        <button className="btn block" id="feedback-btn" onClick={() => openSheet({ kind: "feedback" })}>Send feedback</button>
      </div>

      <div className="card">
        <div className="card-head"><h2>About Pantry Prep</h2></div>
        <div className="rows">
          {[["privacy", "Privacy", "Your store stays on this phone"], ["terms", "Terms and disclaimer", "General guidance, not medical advice"], ["accessibility", "Accessibility", "How we make the app usable for everyone"]].map(([id, t, s]) => (
            <a className="row-item row-link" href={`#${id}`} key={id}><div className="row-main"><span className="t">{t}</span><span className="s">{s}</span></div><span className="chev" aria-hidden="true">›</span></a>
          ))}
        </div>
      </div>
    </>
  );
}
