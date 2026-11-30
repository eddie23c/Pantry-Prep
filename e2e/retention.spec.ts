import { expect, test, type Page } from "@playwright/test";
import { CORS, PHOTO, tab } from "./helpers";

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const item = (uid: string, over: Record<string, unknown>) => ({
  uid, cat: null, name: "Item", pack: "", group: "other", kind: null, kcal: 0, protein: 0, fibre: 0, portions: 0, litres: 0, count: 1, ...over,
});
const tuna = (n: number, bb: string) => item("tuna1", { cat: "tuna", name: "Tuna chunks", pack: "145 g tin", group: "protein", kind: "fish", kcal: 110, protein: 25, portions: 1, count: n, bb });
const corn = item("corn1", { cat: "sweetcorn", name: "Sweetcorn", pack: "198 g tin", group: "fruitveg", kind: "veg", kcal: 130, protein: 4, fibre: 4, portions: 2, count: 2, bb: day(20) });
const crackers = item("crack1", { cat: "crackers", name: "Crackers", pack: "200 g pack", group: "starchy", kind: "crackers", kcal: 900, protein: 20, fibre: 6, portions: 6, count: 2, bb: day(300) });
const water = item("water1", { cat: "water5", name: "Bottled water", pack: "5 L", group: "water", kind: "water", litres: 5, count: 4, added: day(-10) });
const oats = item("oats1", { cat: "oats", name: "Porridge oats", pack: "1 kg bag", group: "starchy", kind: "oats", kcal: 3700, protein: 110, fibre: 90, portions: 25, count: 2, added: day(-10) });

async function seed(page: Page, extra: Record<string, unknown> = {}, items = [tuna(3, day(10)), corn, crackers, water, oats]) {
  await page.addInitScript((s) => { if (!localStorage.getItem("pantry-prep-v1")) localStorage.setItem("pantry-prep-v1", JSON.stringify(s)); }, {
    house: { adults: 1, children: 0, pets: 0, days: 3 }, example: false, items, picked: [], kit: {}, allergies: [], diet: "none", onboarded: true, ...extra,
  });
  await page.route("https://scan.test/alerts**", (r) => r.fulfill({ json: { warnings: [] }, headers: CORS }));
  await page.goto("./");
}

test("rotation night suggests a dinner from food near its date, and cooking it counts as saved", async ({ page }) => {
  await seed(page);
  const card = page.locator("#rotation-card");
  await expect(card.getByText("Tuna and sweetcorn crackers")).toBeVisible();
  await card.getByRole("button", { name: "We cooked it" }).click();
  await expect(page.locator("#saved-card")).toContainText("£");
  await expect(page.locator("#basket-btn")).toContainText("2 packs to buy again");
});

test("restock basket: shop links, and one tap logs everything as bought", async ({ page }) => {
  await seed(page, { restock: [item("r1", { cat: "tuna", name: "Tuna chunks", pack: "145 g tin", group: "protein", kind: "fish", count: 2 })] });
  await page.locator("#basket-btn").click();
  await expect(page.getByRole("link", { name: /Find.*Tuna chunks at Tesco/ })).toHaveAttribute("href", /tesco\.com.*tuna%20chunks%20145g%20tin/);
  await page.getByRole("button", { name: "I bought all 2 packs" }).click();
  await expect(page.locator("#basket-btn")).toHaveCount(0);
});

test("streak shows when fully stocked, and a nudge shows below 3 days", async ({ page }) => {
  await seed(page, { coveredSince: day(-12) });
  await expect(page.locator("#streak")).toContainText("Fully stocked for 12 days");
  await tab(page, "Store");
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "One fewer Bottled water" }).click();
  await expect(page.getByText("Your store is below 3 days now")).toBeVisible();
  await tab(page, "Dashboard");
  await expect(page.locator("#low-nudge")).toContainText("Your store is down to");
});

test("seasonal card shows a Met Office warning for the chosen region", async ({ page }) => {
  await seed(page);
  // Registered after seed's catch-all, so it wins.
  await page.route("https://scan.test/alerts?r=se", (r) => r.fulfill({ json: { warnings: [{ title: "Yellow warning of wind", link: "https://weather.metoffice.gov.uk/warnings-and-advice/uk-warnings", text: "Strong winds", level: "yellow" }] }, headers: CORS }));
  await page.locator("#region-select").selectOption("se");
  await expect(page.locator("#season-card")).toContainText("Yellow warning of wind");
  await expect(page.locator("#season-card")).toContainText("Source: Met Office");
});

test("quick re-scan shows what's gone and changed, then updates in one go", async ({ page }) => {
  await seed(page);
  await page.route("https://scan.test/scan", (r) => r.fulfill({ json: { food: [{ id: "tuna", name: "Tuna", count: 1, confidence: "high" }, { id: "crackers", name: "Crackers", count: 2, confidence: "high" }], kit: [], remaining: 10 }, headers: CORS }));
  await tab(page, "Store");
  await page.locator("#rescan-btn").click();
  await page.locator("#photo-input").setInputFiles(PHOTO);
  await page.getByRole("button", { name: "Find food in 1 photo" }).click();
  const review = page.locator("#rescan-review");
  // Default "This shelf": only food groups seen in the photo can be marked gone.
  await expect(review).toContainText("Porridge oats");
  await expect(review).not.toContainText("Sweetcorn");
  await page.getByRole("button", { name: "Starchy carbs", exact: true }).click();
  await expect(review).toContainText("Porridge oats");
  await expect(review).not.toContainText("Bottled water");
  await page.getByRole("button", { name: "My whole store" }).click();
  await expect(review).toContainText("3 → 1, 2 used");
  await page.getByRole("checkbox", { name: "Mark Bottled water as used" }).uncheck();
  await page.locator("#rescan-apply").click();
  await expect(page.locator("#basket-btn")).toBeVisible();
  await tab(page, "Store");
  await expect(page.locator("#screen-store [data-item]", { hasText: "Bottled water" })).toBeVisible();
  await expect(page.locator("#screen-store [data-item]", { hasText: "Porridge oats" })).toHaveCount(0);
});

test("household: send a store as a link, and the other phone merges it", async ({ page, browser }) => {
  await seed(page, { me: "Sam" });
  await tab(page, "Prepare");
  await page.locator("#send-store-btn").click();
  const link = await page.getByLabel("Share link").inputValue();
  expect(link).toContain("#share=");
  const other = await (await browser.newContext()).newPage();
  await seed(other, {}, [tuna(1, day(200))]);
  await other.goto(link);
  await expect(other.getByText("Sam sent their store")).toBeVisible();
  await other.locator("#merge-btn").click();
  await tab(other, "Store");
  await expect(other.locator("#screen-store [data-item]", { hasText: "Porridge oats" })).toBeVisible();
});
