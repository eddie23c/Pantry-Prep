import { expect, test } from "@playwright/test";
import { CORS, VIDEO, VIDEO_REPLY, OFF_BEANS, onboard, PHOTO, SCAN_REPLY, tab } from "./helpers";

test("first visit: welcome screens, then an empty store", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "One photo of your shelf. Not a barcode per tin." })).toBeVisible();
  await page.getByRole("button", { name: "Get started" }).click();
  await page.getByRole("button", { name: "More adults" }).click();
  await page.getByRole("radio", { name: "7 days" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Start my store" }).click();
  await expect(page.getByRole("heading", { name: "Food store" })).toBeVisible();
  await expect(page.locator("#house-label")).toHaveText("4 people · 7 days");
  await page.reload();
  await expect(page.locator(".onboard")).toHaveCount(0);
});

test("dashboard shows the Be Ready score out of 3 days", async ({ page }) => {
  await onboard(page);
  await tab(page, "Dashboard");
  await expect(page.getByRole("heading", { name: "Be Ready score" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Be Ready: 0 of 3 days" })).toBeVisible();
});

test("add food from the list and see days covered rise", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Add food" }).click();
  await page.getByRole("tab", { name: "Search" }).click();
  await page.getByPlaceholder("Search tins, packets, water…").fill("water");
  await page.getByRole("button", { name: "Add one Bottled water" }).first().click();
  await page.getByRole("button", { name: "Close" }).click();
  await tab(page, "Store");
  await expect(page.locator("#screen-store [data-item]", { hasText: "Bottled water" })).toBeVisible();
});

test("barcode: type a number, confirm the product, add it", async ({ page }) => {
  await page.route("https://world.openfoodfacts.org/**", (r) =>
    r.fulfill({ json: OFF_BEANS, headers: { "access-control-allow-origin": "*" } }));
  await onboard(page);
  await page.getByRole("button", { name: "Add food" }).click();
  await page.getByRole("tab", { name: "Barcode" }).click();
  await page.getByLabel("Or type the number under the barcode").fill("5000157024886");
  await page.getByRole("button", { name: "Look it up" }).click();
  await expect(page.getByLabel("Name")).toHaveValue("Heinz Baked Beans in Tomato Sauce");
  await expect(page.getByLabel("kcal per pack")).toHaveValue("324");
  await page.getByRole("button", { name: "One more" }).click();
  await page.getByRole("button", { name: "Add 2 to store" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await tab(page, "Store");
  await expect(page.locator("#screen-store [data-item]", { hasText: "Heinz Baked Beans" })).toBeVisible();
});

test("barcode: a mistyped number is caught before lookup", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Add food" }).click();
  await page.getByRole("tab", { name: "Barcode" }).click();
  await page.getByLabel("Or type the number under the barcode").fill("5000157024887");
  await page.getByRole("button", { name: "Look it up" }).click();
  await expect(page.getByText("That number doesn't look right")).toBeVisible();
});

test("best-before date shows on the dashboard when it is close", async ({ page }) => {
  await onboard(page, { example: true });
  await tab(page, "Store");
  await page.locator("#screen-store [data-item]", { hasText: "Baked beans" }).click();
  const soon = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel("Best-before date").fill(soon);
  await page.getByRole("button", { name: "Close" }).click();
  await tab(page, "Dashboard");
  await expect(page.getByRole("heading", { name: "Use this month" })).toBeVisible();
});

test("eat and replace: Used puts it on the shopping list, buying it brings it back", async ({ page }) => {
  await onboard(page, { example: true });
  await tab(page, "Store");
  await page.locator("#screen-store [data-item]", { hasText: "Baked beans" }).click();
  await expect(page.getByText(/No date entered, so we estimate about 18 months/)).toBeVisible();
  const soon = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel("Best-before date").fill(soon);
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.locator("#screen-store [data-item]", { hasText: "Baked beans" })).toContainText("Use soon");
  await tab(page, "Dashboard");
  await page.getByRole("button", { name: "Used Baked beans, add to shopping list" }).click();
  await expect(page.getByRole("heading", { name: "Use this month" })).toHaveCount(0);
  await expect(page.getByText("Replaces what you used")).toBeVisible();
  await page.getByRole("button", { name: "Mark Baked beans as bought" }).click();
  await expect(page.getByText("Replaces what you used")).toHaveCount(0);
  await tab(page, "Store");
  await expect(page.locator("#screen-store [data-item]", { hasText: "Baked beans" })).not.toContainText("Use soon");
});

test("use this month: badge on the Store tab opens a page grouped by week", async ({ page }) => {
  await onboard(page, { example: true });
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("pantry-prep-v1")!);
    const d = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
    s.items[0].bb = d(3); s.items[1].bb = d(10); s.items[2].bb = d(25); s.items[3].bb = d(-2);
    localStorage.setItem("pantry-prep-v1", JSON.stringify(s));
  });
  await page.reload();
  const storeTab = page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /Store/ });
  await expect(storeTab).toContainText("4");
  await expect(storeTab).toHaveAccessibleName(/4 to use this month/);
  await storeTab.click();
  await page.locator("#rotate-strip").click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Use this month" })).toBeVisible();
  for (const g of ["Past its date", "This week", "Next week", "Later this month"]) await expect(page.getByRole("heading", { name: g })).toBeVisible();
  await page.locator('[data-group="week"]').getByRole("button", { name: /^Used / }).click();
  await expect(page.getByRole("heading", { name: "This week" })).toHaveCount(0);
  await expect(storeTab).toContainText("3");
});

test("web reminders: use-by dates go to a calendar file", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Add food" }).click();
  await page.getByRole("tab", { name: "Search" }).click();
  await page.getByRole("button", { name: "Add one Tuna chunks" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await tab(page, "Prepare");
  await expect(page.locator("#useby-card")).toContainText("1 item tracked");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Add use-by reminders to my calendar" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("pantry-prep-use-by.ics");
  const text = await (await file.createReadStream()).toArray().then((b) => Buffer.concat(b).toString());
  expect(text).toContain("BEGIN:VEVENT");
  expect(text).toContain("Tuna chunks in your store probably reaches best before");
});

test("allergies hide recipes that may contain them", async ({ page }) => {
  await onboard(page, { example: true });
  await tab(page, "Prepare");
  await page.getByRole("button", { name: "Change" }).click();
  await page.getByRole("button", { name: "Fish" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await tab(page, "Recipes");
  await expect(page.getByText(/hidden because of your allergies/)).toBeVisible();
  await expect(page.locator("#screen-recipes").getByText("Tuna and sweetcorn crackers")).toHaveCount(0);
});

test("kit check date is saved", async ({ page }) => {
  await onboard(page);
  await tab(page, "Prepare");
  await page.getByRole("button", { name: "I checked it today" }).click();
  await expect(page.locator(".kit-check")).toContainText("Last checked");
});

test("privacy, terms and accessibility open from the Prepare tab and by link", async ({ page }) => {
  await onboard(page);
  await tab(page, "Prepare");
  await page.getByRole("link", { name: /Privacy/ }).click();
  await expect(page.getByRole("dialog", { name: "Privacy" })).toContainText("Your store stays on your phone");
  await page.getByRole("button", { name: "Close" }).click();
  await page.goto("./#terms");
  await expect(page.getByRole("dialog", { name: "Terms and disclaimer" })).toBeVisible();
});

test("printable cards open with a stock list and QR code", async ({ page, context }) => {
  await onboard(page, { example: true });
  await tab(page, "Prepare");
  const [popup] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: "Download cards to print" }).click()]);
  await expect(popup.getByRole("heading", { name: "Our emergency store" })).toBeVisible();
  await expect(popup.getByRole("img", { name: /QR code/ })).toBeVisible();
});

test("photo scan: pile photo, invite code, review the list, add to store", async ({ page }) => {
  const bodies: any[] = [];
  await page.route("https://scan.test/scan", async (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: CORS });
    const body = r.request().postDataJSON();
    bodies.push(body);
    if (body.code !== "beta") return r.fulfill({ status: 401, headers: CORS, json: { error: body.code ? "bad_code" : "code_needed" } });
    return r.fulfill({ headers: CORS, json: { ...SCAN_REPLY, remaining: 11 } });
  });
  await onboard(page);
  await page.getByRole("button", { name: "Add food" }).click();
  // Photo is the first and default way to add food.
  await expect(page.getByRole("tab", { name: "Photo" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Photograph a pile of food")).toBeVisible();
  await page.locator("#photo-input").setInputFiles(PHOTO);
  await expect(page.getByRole("img", { name: "Photo 1 to scan" })).toBeVisible();
  await page.getByRole("button", { name: "Find food in 1 photo" }).click();
  await expect(page.getByLabel("Invite code")).toBeFocused();
  await page.getByLabel("Invite code").fill("beta");
  await page.getByRole("button", { name: "Save code and scan" }).click();
  await expect(page.getByText("Found 3 products, 1 to check")).toBeVisible();
  expect(bodies.at(-1).images[0]).toMatch(/^\/9j\//);
  expect(bodies.at(-1).device).toMatch(/^[A-Za-z0-9-]{8,}$/);
  await expect(page.getByText("Dates: read 1 date, estimated 2")).toBeVisible();
  await expect(page.getByLabel("Best-before date for Tuna chunks in spring water")).toHaveValue("2028-03-31");
  await page.getByRole("button", { name: "More Tuna chunks" }).click();
  await page.getByRole("checkbox", { name: "Keep Mystery tin" }).uncheck();
  await page.getByRole("button", { name: "Add 2 items to store" }).click();
  await expect(page.locator("#screen-store [data-item]", { hasText: "Tuna chunks" })).toContainText("4");
  await expect(page.locator("#screen-store [data-item]", { hasText: "Mystery tin" })).toHaveCount(0);
  // The code is remembered, so the next scan goes straight through.
  await page.getByRole("button", { name: "Add food" }).click();
  await page.locator("#photo-input").setInputFiles(PHOTO);
  await page.getByRole("button", { name: "Find food in 1 photo" }).click();
  await expect(page.getByText("Found 3 products")).toBeVisible();
  await expect(page.getByLabel("Invite code")).toHaveCount(0);
});

test("video scan: stills from one video, dates copied across matching packs, then saved", async ({ page }) => {
  const bodies: any[] = [];
  await page.route("https://scan.test/scan", async (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: CORS });
    bodies.push(r.request().postDataJSON());
    return r.fulfill({ headers: CORS, json: { ...VIDEO_REPLY, remaining: 9 } });
  });
  await onboard(page);
  await page.getByRole("button", { name: "Add food" }).click();
  await expect(page.getByText("Or film a short video")).toBeVisible();
  await page.locator("#video-input").setInputFiles(VIDEO);
  await expect(page.getByText(/Took \d stills from your video/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("img", { name: "Video still 1 to scan" })).toBeVisible();
  await page.getByRole("button", { name: "Find food in video" }).click();
  await expect(page.getByText(/Found 4 products/)).toBeVisible();
  const sent = bodies.at(-1);
  expect(sent.video).toBe(true);
  expect(sent.images.length).toBeGreaterThan(1);
  expect(sent.images.length).toBeLessThanOrEqual(6);
  expect(sent.images[0]).toMatch(/^\/9j\//);
  await expect(page.getByText("Dates: read 2 dates, copied 1 from matching packs, estimated 1")).toBeVisible();
  // 4 tins, date read on 1: the same date is used for the rest.
  await expect(page.getByText("Read on 1 of 4, same date used for the rest")).toBeVisible();
  // A second stack with no date visible takes it from the matching tins.
  await expect(page.getByLabel("Best-before date for Chopped tomatoes", { exact: true }).nth(1)).toHaveValue("2027-09-30");
  await expect(page.getByText("Not seen on these, so taken from a matching pack")).toBeVisible();
  await expect(page.getByText(/No date seen, so estimated from the kind of food: about/)).toBeVisible();
  await page.getByRole("button", { name: "Add 4 items to store" }).click();
  await expect(page.locator("#screen-store [data-item]", { hasText: "Chopped tomatoes" }).first()).toBeVisible();
});

test("photo scan: daily limit message, and search is one tap away", async ({ page }) => {
  await page.route("https://scan.test/scan", (r) =>
    r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: CORS }) : r.fulfill({ status: 429, headers: CORS, json: { error: "daily_limit", remaining: 0 } }));
  await onboard(page);
  await page.getByRole("button", { name: "Add food" }).click();
  await page.locator("#photo-input").setInputFiles(PHOTO);
  await page.getByRole("button", { name: "Find food in 1 photo" }).click();
  await expect(page.getByText("That's all the photo scans for today")).toBeVisible();
  await expect(page.getByText("0 photo scans left today")).toBeVisible();
  await page.getByRole("tab", { name: "Search" }).click();
  await expect(page.getByPlaceholder("Search tins, packets, water…")).toBeVisible();
});

test("tester: compare models on one photo, pick the most accurate, see the tally", async ({ page }) => {
  const votes: string[] = [];
  const run = (model: string, count: number, usd: number) => ({ model, ok: true, seconds: 9, usd, food: [{ ...SCAN_REPLY.food[0], count }], kit: [] });
  await page.route("https://scan.test/*", async (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: CORS });
    const path = new URL(r.request().url()).pathname;
    const body = r.request().postDataJSON();
    expect(body.tester).toBe("taste");
    if (path === "/compare") {
      expect(body.images).toHaveLength(1);
      return r.fulfill({ headers: CORS, json: { remaining: 19, results: [run("claude-haiku-5-5", 3, 0.0018), run("claude-opus-5-5", 5, 0.073), { model: "claude-sonnet-5-5", ok: false, error: "failed" }] } });
    }
    if (path === "/vote") votes.push(body.model);
    return r.fulfill({ headers: CORS, json: { compares: 4, votes: 3, none: 1, models: [
      { model: "claude-haiku-5-5", runs: 4, wins: 0, avgItems: 3, avgSeconds: 8, avgUsd: 0.0018 },
      { model: "claude-opus-5-5", runs: 4, wins: 2, avgItems: 5.5, avgSeconds: 20, avgUsd: 0.07 },
    ] } });
  });
  await onboard(page);
  await tab(page, "Prepare");
  await page.getByText("Testing: compare scan models").click();
  await page.getByLabel("Tester code").fill("taste");
  await page.getByRole("button", { name: "Turn on compare scans" }).click();
  await page.getByRole("button", { name: "Add food" }).click();
  await page.getByLabel("Compare models on this photo (tester)").check();
  await page.locator("#photo-input").setInputFiles(PHOTO);
  await page.getByRole("button", { name: "Compare models on this photo" }).click();
  await expect(page.getByRole("region", { name: "Opus 5.5" })).toContainText("5 items");
  await expect(page.getByRole("region", { name: "Opus 5.5" })).toContainText("≈5.8p");
  await expect(page.getByRole("region", { name: "Sonnet 5.5" })).toContainText("did not answer");
  await page.getByRole("button", { name: "Opus 5.5 was most accurate" }).click();
  expect(votes).toEqual(["claude-opus-5-5"]);
  await expect(page.getByText("Found 1 product")).toBeVisible();
  await page.getByRole("button", { name: "Add 1 item to store" }).click();
  await expect(page.locator("#screen-store [data-item]", { hasText: "Tuna chunks" })).toContainText("5");
  await tab(page, "Prepare");
  await page.getByText("Testing: compare scan models").click();
  await page.getByRole("button", { name: "Show results so far" }).click();
  await expect(page.getByRole("row", { name: /Opus 5\.5/ })).toContainText("5.5");
  await expect(page.getByText("4 compares, 3 picks, 1 where none were right")).toBeVisible();
});

test("own API key can be saved and removed", async ({ page }) => {
  await onboard(page);
  await tab(page, "Prepare");
  await page.getByText("Use your own Anthropic API key instead").click();
  await page.getByLabel("Anthropic API key").fill("not-a-key");
  await page.getByRole("button", { name: "Save key" }).click();
  await expect(page.getByText("doesn't look like an Anthropic API key")).toBeVisible();
  await page.getByLabel("Anthropic API key").fill("sk-ant-" + "x".repeat(30));
  await page.getByRole("button", { name: "Save key" }).click();
  await expect(page.locator("#key-card")).toContainText("Key saved");
  await page.locator("#key-card").getByRole("button", { name: "Remove" }).click();
  await expect(page.locator("#key-card")).toContainText("On");
});

test("clear the example store, then back up and restore", async ({ page }) => {
  await onboard(page, { example: true });
  await tab(page, "Prepare");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save a backup file" }).click()]);
  const file = await download.path();
  await tab(page, "Store");
  await page.getByRole("button", { name: "Clear example" }).click();
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(page.locator("#screen-store [data-item]")).toHaveCount(0);
  await tab(page, "Prepare");
  await page.locator("#restore-input").setInputFiles(file);
  await expect(page.getByRole("status")).toHaveText("Store restored from backup");
  await tab(page, "Store");
  await expect(page.locator("#screen-store [data-item]").first()).toBeVisible();
});

test("tick a kit item by hand and it survives a reload", async ({ page }) => {
  await onboard(page);
  await tab(page, "Prepare");
  await page.getByLabel("Torch (battery or wind-up)").check();
  await page.reload();
  await expect(page.getByLabel("Torch (battery or wind-up)")).toBeChecked();
});
