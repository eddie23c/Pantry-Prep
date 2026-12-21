// The shopping list sheet: long-life food to fill the store's gaps, with links to search for each
// item at Tesco or Sainsbury's, and a copy of the list to paste anywhere.
import { useState } from "react";
import * as C from "../calc";
import { CAT } from "../data";
import { earns, listText, searchTerm, shopRel, shopSearchUrl, SHOPS, type Shop } from "../shops";
import { GroupDot } from "./common";
import { useApp } from "./appState";
import { Sheet } from "./Sheets";

export function EarnNote() {
  return earns() ? <p className="small muted">Pantry Prep may earn a small commission if you buy through these links. It costs you nothing extra and never changes what we recommend.</p> : null;
}

export function ShopSheet() {
  const { state } = useApp();
  const [shop, setShop] = useState<Shop>("tesco");
  const [status, setStatus] = useState("");
  const lines = C.shoppingList(state), restock = state.restock || [];
  const text = listText(lines, restock);
  const paid = earns();
  const rows = [
    ...restock.map((r) => ({ key: "r" + r.uid, group: r.group, n: r.count, name: r.name, sub: `${r.pack ? `${r.pack} · ` : ""}Replaces what you used`, term: r.cat ? searchTerm(r.cat) : `${r.name} ${r.pack}`.trim() })),
    ...lines.map((l) => ({ key: l.id, group: CAT[l.id].group, n: l.n, name: CAT[l.id].name, sub: `${CAT[l.id].pack} · ${l.why}`, term: searchTerm(l.id) })),
  ];
  return (
    <Sheet title="Shopping list">
      <p className="small muted">Long-life food only: tins, cartons and dry goods that keep for months without a fridge. Picked to balance your store across the Eatwell food groups.</p>
      <div className="seg" role="group" aria-label="Shop at">
        {(Object.keys(SHOPS) as Shop[]).map((s) => <button key={s} aria-pressed={shop === s} className={shop === s ? "on" : ""} onClick={() => setShop(s)}>{SHOPS[s]}</button>)}
      </div>
      <div className="card">
        {rows.length ? (
          <div className="rows" id="shop-list">
            {rows.map((r) => (
              <div className="row-item" key={r.key}>
                <GroupDot group={r.group} tint={16}><span className="num">{r.n}×</span></GroupDot>
                <div className="row-main"><span className="t">{r.name}</span><span className="s">{r.sub}</span></div>
                <a className="link-btn" href={shopSearchUrl(shop, r.term)} target="_blank" rel={shopRel(paid)}>Find ↗<span className="sr-only"> {r.name} at {SHOPS[shop]}</span></a>
              </div>
            ))}
          </div>
        ) : <p className="empty-line">Nothing to buy. Your store covers every target.</p>}
      </div>
      <button className="btn primary block" id="copy-list-btn" disabled={!text} onClick={() => {
        navigator.clipboard?.writeText(text).then(() => setStatus("List copied. Paste it into a note, a message or the shop's search."), () => setStatus("The list could not be copied here."));
      }}>Copy the list</button>
      <p className="status" aria-live="polite">{status}</p>
      <p className="small muted">{SHOPS[shop]} does not let other apps fill your basket, so each Find opens its search for that item. Tap + on the Home screen when you have bought something, to log it.</p>
      <EarnNote />
    </Sheet>
  );
}
