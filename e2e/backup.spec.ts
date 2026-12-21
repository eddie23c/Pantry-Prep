import { expect, test } from "@playwright/test";
import { onboard, tab } from "./helpers";

test("backup reminder, then add a backup to a store or replace it, with undo", async ({ page }) => {
  await onboard(page, { example: true });
  await tab(page, "Store");
  await page.getByRole("button", { name: "Clear example" }).click();
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  // Put a real store in place: five tins, so the first-backup reminder shows.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("pantry-prep-v1")!);
    s.items = [1, 2, 3, 4, 5].map((n) => ({ uid: "t" + n, cat: "tuna", name: "Tuna chunks", pack: "145 g tin", group: "protein", kind: "fish", kcal: 110, protein: 25, fibre: 0, portions: 1, litres: 0, count: n }));
    localStorage.setItem("pantry-prep-v1", JSON.stringify(s));
  });
  await page.reload();
  await tab(page, "Dashboard");
  const nudge = page.locator("#backup-nudge");
  await expect(nudge).toContainText("Keep your store safe");
  const [download] = await Promise.all([page.waitForEvent("download"), nudge.getByRole("button", { name: "Back up now" }).click()]);
  await expect(nudge).toHaveCount(0);
  const file = await download.path();

  await tab(page, "Prepare");
  await expect(page.locator("#backup-last")).toContainText("Last backup");
  // Change the store: drop to one item.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("pantry-prep-v1")!);
    s.items = s.items.slice(0, 1);
    localStorage.setItem("pantry-prep-v1", JSON.stringify(s));
  });
  await page.reload();
  await tab(page, "Prepare");
  const card = page.locator("#backup-card");
  await page.locator("#restore-input").setInputFiles(file);
  await expect(card).toContainText("5 items");
  await expect(card).toContainText("This phone has 1 item");
  await card.getByRole("button", { name: "Add to my store" }).click();
  await expect(page.getByRole("status")).toContainText("Added 4 items from your backup");
  await tab(page, "Store");
  await expect(page.locator("#screen-store [data-item]")).toHaveCount(5);

  // Adding the same backup again changes nothing.
  await tab(page, "Prepare");
  await page.locator("#restore-input").setInputFiles(file);
  await card.getByRole("button", { name: "Add to my store" }).click();
  await expect(page.getByRole("status")).toContainText("already here");

  // Replace, then undo.
  await page.locator("#restore-input").setInputFiles(file);
  await card.getByRole("button", { name: "Replace my store" }).click();
  await expect(page.getByRole("status")).toContainText("Store restored from backup");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);

  // Not a backup.
  await page.locator("#restore-input").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(card).toContainText("That file is not a Pantry Prep backup.");
});

test("not now hides the backup reminder", async ({ page }) => {
  await onboard(page);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("pantry-prep-v1")!);
    s.items = [1, 2, 3, 4, 5].map((n) => ({ uid: "t" + n, name: "Tin " + n, pack: "", group: "other", kcal: 100, protein: 1, fibre: 1, portions: 1, litres: 0, count: 1 }));
    localStorage.setItem("pantry-prep-v1", JSON.stringify(s));
  });
  await page.reload();
  await tab(page, "Dashboard");
  await page.locator("#backup-nudge").getByRole("button", { name: "Not now" }).click();
  await expect(page.locator("#backup-nudge")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#backup-nudge")).toHaveCount(0);
});
