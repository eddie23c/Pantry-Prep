// Builds the privacy notice, terms and accessibility statement as standalone web pages
// (privacy.html, terms.html, accessibility.html), for the App Store, Google Play and councils,
// who need a plain link that opens without the app. vite.config.ts writes them at build time.
import { LEGAL, type LegalPage } from "./legal";

export const LEGAL_FILES: Record<LegalPage, string> = {
  privacy: "privacy.html",
  terms: "terms.html",
  accessibility: "accessibility.html",
};

const STYLE = `
:root { --bg: #f3f5f1; --card: #fff; --ink: #14201c; --muted: #4d5c56; --brand: #12382f; --leaf: #1d6f57; --line: #dfe5e0; }
@media (prefers-color-scheme: dark) { :root { --bg: #0b1512; --card: #13201c; --ink: #e6eee9; --muted: #95a59e; --line: #24342e; --leaf: #6fc6a6; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; }
header { background: var(--brand); color: #fff; padding: 28px 16px; }
header div, main, footer { max-width: 680px; margin: 0 auto; }
header img { width: 48px; height: 48px; vertical-align: middle; margin-right: 12px; border-radius: 12px; }
h1 { display: inline; font-size: 1.6rem; vertical-align: middle; letter-spacing: -0.02em; }
main { padding: 8px 16px 24px; }
section { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 8px 20px 16px; margin-top: 16px; overflow-wrap: anywhere; }
h3 { font-size: 1.1rem; margin: 20px 0 4px; }
ul { padding-left: 20px; }
li { margin: 6px 0; }
a { color: var(--leaf); }
.lead { font-weight: 700; font-size: 1.05rem; }
.small, .muted { color: var(--muted); font-size: .9rem; }
footer { padding: 0 16px 48px; color: var(--muted); font-size: .9rem; }
@media print { header { background: none; color: #000; } section { border: 0; } }
`;

/** One legal page as a complete HTML document, linking to the other two and back to the app. */
export function legalPageHtml(page: LegalPage): string {
  const doc = LEGAL[page];
  const others = (Object.keys(LEGAL) as LegalPage[]).filter((p) => p !== page)
    .map((p) => `<a href="./${LEGAL_FILES[p]}">${LEGAL[p].title}</a>`).join(" · ");
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pantry Prep: ${doc.title}</title>
<meta name="description" content="${doc.title} for Pantry Prep, the free app for building a three-day emergency food and water store.">
<link rel="icon" href="./icon.svg" type="image/svg+xml">
<style>${STYLE}</style>
</head>
<body>
<header><div><img src="./icon.svg" alt=""><h1>Pantry Prep: ${doc.title}</h1></div></header>
<main><section>${doc.html}</section></main>
<footer><p><a href="./">Open Pantry Prep</a> · ${others} · <a href="./support.html">Support</a></p></footer>
</body>
</html>
`;
}
