// Met Office severe weather warnings for the person's region, from the Met Office's free public
// RSS feeds. The scan worker fetches the feed (browsers can't read it directly) and returns the
// warnings as JSON. The Met Office asks that each warning links to its own page and is credited.
// Pure, tested in alerts.test.ts. Shared by the app and the worker.

export const REGIONS: Record<string, string> = {
  se: "London and South East England", sw: "South West England", ee: "East of England",
  em: "East Midlands", wm: "West Midlands", yh: "Yorkshire and Humber", ne: "North East England",
  nw: "North West England", wl: "Wales", ni: "Northern Ireland", dg: "SW Scotland, Lothian and Borders",
  st: "Strathclyde", ta: "Central, Tayside and Fife", gr: "Grampian", he: "Highlands and Eilean Siar",
  os: "Orkney and Shetland",
};

export const feedUrl = (region: string) => `https://weather.metoffice.gov.uk/public/data/PWSCache/WarningsRSS/Region/${region}`;
export const WARNINGS_PAGE = "https://weather.metoffice.gov.uk/warnings-and-advice/uk-warnings";

export interface Warning {
  title: string;
  link: string;
  text: string;
  level: "yellow" | "amber" | "red" | null;
}

const decode = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();

function tag(xml: string, name: string): string {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decode(m[1]) : "";
}

/** Reads the warnings out of a Met Office warnings RSS feed. Only Met Office links are kept. */
export function parseWarnings(xml: string): Warning[] {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  return items.slice(0, 10).flatMap((it): Warning[] => {
    const title = tag(it, "title").slice(0, 200);
    if (!title) return [];
    const link = tag(it, "link");
    const lvl = title.match(/\b(yellow|amber|red)\b/i);
    return [{
      title,
      link: /^https:\/\/([a-z]+\.)?metoffice\.gov\.uk\//.test(link) ? link : WARNINGS_PAGE,
      text: tag(it, "description").slice(0, 400),
      level: lvl ? (lvl[1].toLowerCase() as Warning["level"]) : null,
    }];
  });
}

/** Which Be Ready kit to check for a warning, and a one-line tip. */
export function warningAdvice(title: string): { kit: string[]; tip: string } {
  const t = title.toLowerCase();
  if (/snow|ice/.test(t)) return { kit: ["warmth", "torch", "powerbank"], tip: "Keep warm layers to hand, charge your power bank and check you have food for a few days indoors." };
  if (/wind|storm|thunder|lightning/.test(t)) return { kit: ["torch", "radio", "powerbank"], tip: "Power cuts are likely. Charge your power bank, find the torch and radio, and plan a no-cook meal." };
  if (/rain|flood/.test(t)) return { kit: ["documents", "firstaid", "torch"], tip: "Put key documents in a waterproof bag and keep your kit somewhere high up." };
  if (/heat/.test(t)) return { kit: ["water", "medication"], tip: "Drink more water than usual and keep bottled water somewhere cool." };
  if (/fog/.test(t)) return { kit: [], tip: "Allow extra time for journeys and keep a charged phone." };
  return { kit: ["torch", "radio", "powerbank"], tip: "Check your kit is ready and your power bank is charged." };
}
