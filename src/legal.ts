// Privacy notice, terms of use and accessibility statement, shown in the app's sheet and built
// into privacy.html and terms.html for the App Store, Google Play and councils (vite.config.ts).
// Plain English, written from ICO guidance (UK GDPR and PECR). This is not legal advice.
// Update LAST_UPDATED whenever the wording changes, and fill in COMPANY once it is registered.
export const LAST_UPDATED = "30 November 2026";

/**
 * Who runs Pantry Prep. Leave a field empty until it is known: the pages fall back to
 * neutral wording, so nothing half-filled ever shows. Fill these in once the company is
 * registered and the email address works.
 */
export const COMPANY = {
  /** Registered name, e.g. "Pantry Prep Ltd". */
  name: "",
  /** Companies House number. */
  number: "",
  /** Registered office address, on one line. */
  address: "",
  /** An inbox that is read, for privacy requests and questions, e.g. "hello@pantryprep.co.uk". */
  email: "",
  /** ICO data protection fee registration number, once paid. */
  icoNumber: "",
};

const ISSUES = "https://github.com/eddie23c/Pantry-Prep/issues";
const ext = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;

/** "us at hello@…" if there is an email address, otherwise the GitHub page. */
export function contactHtml(c = COMPANY): string {
  return c.email ? `<a href="mailto:${c.email}">${c.email}</a>` : ext(ISSUES, "the Pantry Prep project page on GitHub");
}

/** The "who we are" sentence, with whatever company details are filled in. */
export function whoWeAreHtml(c = COMPANY): string {
  if (!c.name) return "Pantry Prep is made by an independent developer in the UK, who is setting up a limited company to run it. Until then, the developer is responsible for your data. This notice will name the company once it is registered.";
  const num = c.number ? `, company number ${c.number}` : "";
  const addr = c.address ? `. Our registered office is ${c.address}` : "";
  const ico = c.icoNumber ? ` We are registered with the Information Commissioner's Office, number ${c.icoNumber}.` : "";
  return `Pantry Prep is run by ${c.name}, a company registered in England and Wales${num}${addr}. We are the controller of the personal data described here.${ico}`;
}

const CONTACT = contactHtml();

export type LegalPage = "privacy" | "terms" | "accessibility";

export const LEGAL: Record<LegalPage, { title: string; html: string }> = {
  privacy: {
    title: "Privacy",
    html: `
<p class="lead">Your store stays on your phone. Pantry Prep has no accounts, no tracking, no adverts and no cookies. This notice explains the few times something does leave your phone, and your rights.</p>
<h3>Who we are</h3>
<p>${whoWeAreHtml()} You can contact us about privacy at ${CONTACT}.</p>
<h3>What stays on your phone</h3>
<p>Everything you enter is saved in this app's storage on your device: household size, food, best-before dates, kit checklist, reminders, allergies and diet. We do not have a server that receives it, so we cannot see it, lose it or share it. The app also saves a random id for your phone (used for the scan limit, below) and, if you add one, your own Anthropic key. Neither is linked to your name.</p>
<p>This is the only storage the app uses on your device, and it is needed for the app to work, so there is no cookie banner. If you save a backup file, it goes wherever you choose. Anyone who has that file can read your store, so keep it somewhere safe.</p>
<h3>When something leaves your phone</h3>
<ul>
<li><b>Loading the app.</b> The website is hosted on GitHub Pages. Like any website, GitHub receives your internet (IP) address and browser details when the app loads, and may keep them in its logs for security. See ${ext("https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement", "GitHub's privacy statement")}.</li>
<li><b>Photo and video scanning.</b> Your photos (or a few still frames picked from a video on your phone) are shrunk on your phone and sent to the Pantry Prep scanner, which runs on Cloudflare. It passes them to Anthropic, the company that makes Claude, to find the food and dates in them, and sends the list back. The scanner does not save the photos. Anthropic processes them for us under its commercial terms: it does not use them to train its models, and keeps them only for a short time for safety checks before deleting them. See ${ext("https://www.anthropic.com/legal/privacy", "Anthropic's privacy policy")}. Please avoid photographing people, documents or anything else private.</li>
<li><b>Scan limits.</b> To share free scans fairly and stop misuse, the scanner counts photos against your phone's random id and your IP address. The counts are deleted at the start of the next day (midnight UTC). Cloudflare also keeps short technical logs of each request, including the IP address, for a few days for security and fault-finding. Our own log lines record only how many photos were sent, which model read them and whether it worked, never the photos or the food found. If a quick "are you human" check appears before a scan, it is run by Cloudflare Turnstile, which looks at your browser and connection to spot bots and does not use cookies for advertising.</li>
<li><b>Your own key, or Claude.</b> If you add your own Anthropic key, photos go straight from your phone to Anthropic under your own account, and the key stays on this device and is not included in backups. If you open Pantry Prep inside Claude, scans run through your own Claude account.</li>
<li><b>Barcode scanning.</b> The camera reads the barcode on your phone. Only the barcode number is sent to ${ext("https://world.openfoodfacts.org/privacy", "Open Food Facts")} to look up the product. Your camera picture is never sent.</li>
<li><b>Weather warnings.</b> If you choose a region for weather warnings, the app asks the Pantry Prep scanner for that region's Met Office warnings. Only the region code is sent, nothing about you or your store.</li>
<li><b>Sharing with your household.</b> If you send your store to someone, it is packed into a link that you send yourself, for example by message. It travels inside the link, after the # sign, so it is never sent to our servers or GitHub's. Anyone you give the link to can see it, including any allergies and diet, so share it only with people you live with.</li>
<li><b>Feedback.</b> If you send feedback, it opens your own email app or a GitHub page with your note filled in. Nothing is sent until you press send there. By email, we receive your email address and message, and use them only to read and reply to it. We delete feedback emails within two years. On GitHub, your note and GitHub username are public.</li>
<li><b>Shopping and other links.</b> Links to gov.uk, shops and other sites open those sites, which have their own privacy policies. A shopping link sends only the name of the item you tapped as a search, nothing about your store. Shops may set their own cookies once you are on their site. Some links may earn Pantry Prep a small commission, and the app says so next to them.</li>
</ul>
<h3>On iPhone</h3>
<p>The iPhone app keeps your store in the app's own storage, the same way. Reminders are scheduled on the phone by iOS, with no server. Calendar reminders are a file you add to your own calendar. Camera and photo access are used only when you choose to scan. Deleting the app deletes everything it saved. Apple may share anonymous crash and usage figures with us if you agreed to that in your iPhone settings.</p>
<h3>Allergies and diet</h3>
<p>Allergy and diet choices can say something about your health, so they never leave your phone unless you share your store yourself. They are only used to hide recipes that may not suit you.</p>
<h3>Why we are allowed to use it</h3>
<ul>
<li>Scanning your photos, and the barcode and weather lookups: to give you the service you asked for (contract).</li>
<li>Scan counts and security logs: our legitimate interest in keeping free scans fair, stopping misuse and fixing faults.</li>
<li>Feedback: our legitimate interest in replying to you and improving the app.</li>
</ul>
<h3>Who else handles it</h3>
<p>Only these companies, each acting for us or providing the part you chose: Cloudflare (runs the scanner and any bot check), Anthropic (reads the photos), GitHub (hosts the website) and Open Food Facts (barcode lookups). We do not sell your data or share it for advertising. Cloudflare, Anthropic and GitHub may handle data in the United States or elsewhere outside the UK. Where they do, it is protected by the UK's approved safeguards, such as the UK-US data bridge or the UK addendum to standard contract clauses.</p>
<h3>Your rights</h3>
<p>You can ask to see, correct or delete personal data we hold about you, to object to how we use it, or to restrict it. Most of what you enter only exists on your phone, so you can change or delete it in the app at any time. To delete everything, clear this site's data in your browser settings, or delete the app. For anything held elsewhere, such as a feedback email, contact us at ${CONTACT}. We will reply within one month.</p>
<h3>Children</h3>
<p>Pantry Prep is meant for adults planning for their household. It is not aimed at children under 13, and we do not knowingly collect their data.</p>
<h3>Keeping it safe</h3>
<p>Data sent from the app is encrypted in transit (HTTPS). The scanner only accepts requests from the Pantry Prep app and holds no photos or store contents.</p>
<h3>Changes</h3>
<p>If we add anything new, such as optional sign-in, paid features or anonymous usage statistics, we will update this notice first and tell you in the app. The date below shows the latest version.</p>
<h3>Complaints</h3>
<p>If you are unhappy with how your data is handled, please tell us first at ${CONTACT}. You can also complain to the ${ext("https://ico.org.uk/make-a-complaint/", "Information Commissioner's Office")} (ico.org.uk, 0303 123 1113).</p>
<p class="small muted">Last updated ${LAST_UPDATED}.</p>`,
  },
  terms: {
    title: "Terms and disclaimer",
    html: `
<p class="lead">Pantry Prep is a free tool to help you plan. It gives general guidance, not medical, dietary or safety advice.</p>
<h3>About these terms</h3>
<p>${whoWeAreHtml().replace(" We are the controller of the personal data described here.", "")} By using Pantry Prep you agree to these terms. Please also read the privacy notice. Contact us at ${CONTACT}.</p>
<h3>Follow official advice first</h3>
<p>In an emergency, follow instructions from the emergency services and the UK Government. Pantry Prep is based on the government's ${ext("https://beready.campaign.gov.uk/be-ready-for-emergencies/", "Be Ready")} advice, but it is not a government service and is not endorsed by the government.</p>
<h3>Food, nutrition and allergies</h3>
<ul>
<li>Nutrition figures are typical values or estimates. Scanned products may be wrong. Check the pack.</li>
<li>Daily targets are approximate and will not suit everyone. If you are pregnant, have a medical condition, or care for babies or people with special diets, ask a health professional what to store.</li>
<li>Allergen information is a guide only. Brands and recipes differ, so always read the label. Never rely on Pantry Prep to say a food is safe for an allergy.</li>
<li>Best-before and use-by dates marked as estimates are guesses from the kind of food. Always check the date on the pack, and check food is in good condition before you eat it.</li>
</ul>
<h3>Photo scanning</h3>
<p>Photo scans are read by an AI model and can miss items, add ones that are not there, or misread dates. Check the list before you add it. Free scans have a daily limit, which we may change, pause or stop, for example if costs rise. You must not try to get round the limits, send photos of people without their agreement, or send anything illegal or unrelated to your food store.</p>
<h3>Using the app</h3>
<ul>
<li>The app is provided as it is, free of charge, and may change or stop. Keep a backup file and the printed cards in case your phone is lost or broken.</li>
<li>Use Pantry Prep for your own household. Do not misuse it, overload or attack the scanner, or copy it in bulk with automated tools.</li>
<li>You are responsible for any API key you add for photo scanning, and any charges from that provider.</li>
<li>Your data stays yours. We only use photos you send to scan them for you.</li>
</ul>
<h3>Shops and other sites</h3>
<p>Shopping links are suggestions. Prices, stock and products are up to each shop, and anything you buy is between you and the shop. Some links may earn us a small commission at no extra cost to you, and we say so next to them. Links to other sites are for information; we do not control or endorse them.</p>
<h3>Paid features</h3>
<p>Pantry Prep is free. If we offer optional paid features or tips in future, we will show their price and terms before you pay, and your legal rights as a consumer will apply.</p>
<h3>Liability</h3>
<p>We take care to make Pantry Prep accurate, but we cannot promise it is complete or error-free. As far as the law allows, we are not liable for any loss arising from using it, or for losses we could not foresee. Pantry Prep is for household use, so we are not liable for business losses. Nothing here limits liability that cannot be limited by law, such as for death or personal injury caused by negligence, or fraud, and nothing affects your legal rights as a consumer.</p>
<h3>Data and credits</h3>
<p>Product data comes from ${ext("https://world.openfoodfacts.org/", "Open Food Facts")} under the Open Database Licence. The Pantry Prep name, logo and design belong to us.</p>
<h3>Changes to these terms</h3>
<p>We may update these terms as the app changes. We will tell you in the app about important changes. The date below shows the latest version.</p>
<h3>Law</h3>
<p>These terms are governed by the law of England and Wales. If you live in Scotland or Northern Ireland, you can also bring a claim in your local courts.</p>
<p class="small muted">Last updated ${LAST_UPDATED}.</p>`,
  },
  accessibility: {
    title: "Accessibility",
    html: `
<p class="lead">We want everyone to be able to use Pantry Prep, including people who use a screen reader, larger text, a keyboard or voice control.</p>
<h3>What we aim for</h3>
<p>We aim to meet the <a href="https://www.w3.org/TR/WCAG22/" target="_blank" rel="noopener">Web Content Accessibility Guidelines (WCAG) 2.2</a> at level AA. The app:</p>
<ul>
<li>works with screen readers, with labels on buttons, rings and charts</li>
<li>can be used with a keyboard alone</li>
<li>follows your phone's text size, dark mode and reduced motion settings</li>
<li>has buttons large enough to tap easily, at least 24 pixels across</li>
<li>prints in large black and white type</li>
</ul>
<h3>Known limits</h3>
<ul>
<li>Photo and barcode scanning need the camera. You can choose saved photos, type a barcode number or search the food list instead.</li>
<li>We check every change with automated accessibility tests, but have not yet had the app tested by disabled users.</li>
</ul>
<h3>Tell us about a problem</h3>
<p>If something is hard to use, please tell us at ${CONTACT}. Say what you were trying to do and what device you use.</p>
<p class="small muted">This statement was prepared on ${LAST_UPDATED}.</p>`,
  },
};
