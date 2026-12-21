// Links to buy what the store is missing: supermarket searches for food, Amazon UK for kit.
// Pure, tested in shops.test.ts.
//
// Tesco and Sainsbury's have no public way for another app to fill a basket, so each line opens
// that shop's search for the item. Affiliate codes are left empty until Pantry Prep joins a
// programme. When one is set, links carry it and the app shows a "we may earn" note, as the
// ASA and CMA require for paid links.
import { CAT } from "./data";
import type { ShopLine } from "./calc";

export const AFFILIATE = {
  /** Amazon Associates UK tracking id, like "pantryprep-21". Empty: plain Amazon links. */
  amazonTag: "",
  /**
   * Optional wrapper for supermarket links from an affiliate network, with {url} where the
   * encoded shop link goes. For Awin: "https://www.awin1.com/cread.php?awinmid=MID&awinaffid=ID&ued={url}".
   */
  tesco: "",
  sainsburys: "",
};

export type Shop = "tesco" | "sainsburys";
export const SHOPS: Record<Shop, string> = { tesco: "Tesco", sainsburys: "Sainsbury's" };

const wrap = (template: string, url: string) => (template ? template.replace("{url}", encodeURIComponent(url)) : url);

/** What to type into a shop's search for a catalogue item, like "chickpeas 400g tin". */
export function searchTerm(id: string): string {
  const c = CAT[id];
  if (!c) return id;
  return (c.shop || `${c.name} ${c.pack}`).replace(/(\d)\s+(g|ml|kg|l)\b/gi, "$1$2").toLowerCase();
}

export function shopSearchUrl(shop: Shop, term: string, aff = AFFILIATE): string {
  const q = encodeURIComponent(term);
  const url = shop === "tesco"
    ? `https://www.tesco.com/groceries/en-GB/search?query=${q}`
    : `https://www.sainsburys.co.uk/gol-ui/SearchResults/${q}`;
  return wrap(aff[shop], url);
}

export function amazonSearchUrl(term: string, aff = AFFILIATE): string {
  const tag = aff.amazonTag ? `&tag=${encodeURIComponent(aff.amazonTag)}` : "";
  return `https://www.amazon.co.uk/s?k=${encodeURIComponent(term)}${tag}`;
}

/** True when any link in the app earns a commission, so the app must say so. */
export function earns(aff = AFFILIATE): boolean {
  return !!(aff.amazonTag || aff.tesco || aff.sainsburys);
}

/** rel for an outside shop link: "sponsored" when it carries an affiliate code. */
export function shopRel(paid: boolean): string {
  return paid ? "sponsored noopener" : "noopener";
}

/** The list as plain text, to paste into a shop's "shop from a list" box or a notes app. */
export function listText(lines: ShopLine[], restock: { name: string; pack: string; count: number }[] = []): string {
  const rows = [
    ...restock.map((r) => `${r.count} x ${r.name}${r.pack ? ` (${r.pack})` : ""}`),
    ...lines.map((l) => `${l.n} x ${CAT[l.id].name} (${CAT[l.id].pack})`),
  ];
  return rows.length ? `Pantry Prep shopping list\n${rows.join("\n")}` : "";
}
