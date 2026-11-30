// Shared household with no server: send your store as a link, and the other phone merges it.
import { useEffect, useState } from "react";
import { defaultState } from "../storage";
import { qrSvg } from "../print";
import { decodeShare, encodeShare, mergeStores, shareLink, type MergeStats, type SharePayload } from "../share";
import { plural } from "./common";
import { Sheet } from "./Sheets";
import { useApp } from "./appState";

/** QR codes stop scanning reliably beyond this many characters. */
const QR_MAX = 1800;

function ago(ms: number): string {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${plural(m, "minute", "minutes")} ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${plural(h, "hour", "hours")} ago`;
  return `${plural(Math.round(h / 24), "day", "days")} ago`;
}

/** Prepare card: name, send, and how it works. */
export function HouseholdCard() {
  const { state, update } = useApp();
  const [link, setLink] = useState("");
  const [status, setStatus] = useState("");
  const [qr, setQr] = useState(false);
  const send = async () => {
    const url = shareLink(location.href, await encodeShare(state, state.me || ""));
    setLink(url);
    const text = `${state.me ? `${state.me}'s` : "Our"} Pantry Prep store. Open this to update yours.`;
    if (navigator.share) {
      try { await navigator.share({ title: "Pantry Prep store", text, url }); setStatus("Sent. When they open it, their store updates."); return; }
      catch (e: any) { if (e?.name === "AbortError") { setStatus(""); return; } }
    }
    navigator.clipboard?.writeText(url).then(() => setStatus("Link copied. Paste it in a message to your household."), () => setStatus("Copy the link below and send it."));
  };
  return (
    <div className="card" id="household-card">
      <div className="card-head"><h2>Share with your household</h2></div>
      <p className="small muted">Each phone keeps its own copy of the store. After you add food or mark something used, send your store to the others. Opening the link merges it into theirs, and the newest change to each item wins.</p>
      <label className="field" htmlFor="me-name">
        <span className="t">Your name</span>
        <span className="s">So they know who sent it</span>
        <input id="me-name" type="text" maxLength={40} autoComplete="given-name" value={state.me || ""} onChange={(e) => { const v = e.target.value; update((s) => { if (v.trim()) s.me = v.slice(0, 40); else delete s.me; }); }} />
      </label>
      <button className="btn primary block" id="send-store-btn" disabled={state.example || !state.items.length} onClick={send}>Send my store to my household</button>
      <p className="status" aria-live="polite">{status}</p>
      {link && (
        <>
          <input className="share-link" readOnly value={link} aria-label="Share link" onFocus={(e) => e.target.select()} />
          {link.length <= QR_MAX
            ? <button className="btn block" onClick={() => setQr(!qr)}>{qr ? "Hide QR code" : "Show a QR code to scan instead"}</button>
            : <p className="small muted">Your store is too big for a QR code, so send the link.</p>}
          {qr && link.length <= QR_MAX && <div className="share-qr" dangerouslySetInnerHTML={{ __html: qrSvg(link, "QR code for your store") }} />}
        </>
      )}
      <details className="small">
        <summary>Privacy and limits</summary>
        <p className="muted">The store travels inside the link itself, after the # sign, so it never reaches any server, ours included. Anyone with the link can see your food list and household size, so send it only to people you live with. It isn't live: a change shows on the other phone once it's been sent and opened.</p>
      </details>
    </div>
  );
}

/** Opened from a share link: what it would change, and a button to merge it. */
export function ReceivedSheet({ code }: { code: string }) {
  const { state, replace, closeSheet, toast, go } = useApp();
  const [p, setP] = useState<SharePayload | null | undefined>(undefined);
  useEffect(() => { decodeShare(code).then(setP); }, [code]);
  const fresh = !state.onboarded || state.example;
  const base = fresh ? { ...defaultState(), items: [], picked: [], example: false, onboarded: true } : state;
  const merged = p ? mergeStores(base, p.state) : null;
  const who = p?.from || "Someone in your household";
  const line = (s: MergeStats) => [s.added && `${plural(s.added, "new item", "new items")}`, s.updated && `${plural(s.updated, "change", "changes")}`, s.removed && `${plural(s.removed, "item used up", "items used up")}`].filter(Boolean).join(", ") || "Nothing new: your stores already match";
  return (
    <Sheet title="Store from your household">
      {p === undefined && <p className="small muted">Opening the link…</p>}
      {p === null && <p className="small">That link didn't work. It may have been cut short when it was sent. Ask for it again.</p>}
      {p && merged && (
        <>
          <div className="card">
            <p><b>{who}</b> sent their store {ago(p.at)}.</p>
            <p className="small muted" id="merge-summary">{fresh ? `${plural(p.state.items.length, "item", "items")} for ${plural(p.state.house.adults + p.state.house.children, "person", "people")}.` : line(merged.stats)}</p>
          </div>
          <button className="btn primary block" id="merge-btn" onClick={() => {
            replace(merged.state);
            toast(fresh ? `You're sharing a store with ${who}` : "Store updated");
            closeSheet(); go("home");
          }}>{fresh ? "Use this store" : "Update my store"}</button>
          <button className="btn block" onClick={closeSheet}>Not now</button>
          <p className="small muted">{fresh ? "It replaces the example store on this phone." : "Food you added that they don't have stays. Where you both changed the same item, the newer change wins."}</p>
        </>
      )}
    </Sheet>
  );
}
