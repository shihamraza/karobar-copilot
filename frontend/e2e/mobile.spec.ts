import { expect, test } from "@playwright/test";
import { ownerLogin } from "./helpers";

// UI-*: every owner page fits a 390px phone with no sideways scrolling.
const pages = ["/app", "/app/orders", "/app/inbox", "/app/approvals", "/app/deliveries", "/app/customers", "/app/inventory", "/app/finance", "/app/settings", "/app/setup"];

test("owner pages fit a 390px phone", async ({ page }) => {
  await ownerLogin(page);
  for (const p of pages) {
    await page.goto(p);
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${p} scrolls sideways`).toBeLessThanOrEqual(1);
  }
});
