import { expect, type Page } from "@playwright/test";

export async function ownerLogin(page: Page) {
  page.on("dialog", (d) => d.accept());
  await page.goto("/login");
  await page.locator("#pin").fill("1234");
  await expect(page).toHaveURL(/\/app/);
}

export async function setBusiness(page: Page, label: "General shop" | "Home bakery" | "Restaurant") {
  await page.goto("/app/settings");
  await page.getByRole("button", { name: label }).first().click();
}

export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}
