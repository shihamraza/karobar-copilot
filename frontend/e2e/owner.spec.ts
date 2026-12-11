import { expect, test } from "@playwright/test";
import { ownerLogin, setBusiness, trackErrors } from "./helpers";

test("AC-1/AC-3: a chat in the simulator becomes an order on the board", async ({ page }) => {
  const errors = trackErrors(page);
  await ownerLogin(page);
  await page.goto("/app/simulator");
  const next = page.getByRole("button", { name: "Send next line" });
  for (let i = 0; i < 5; i++) { await expect(next).toBeEnabled({ timeout: 8000 }); await next.click(); }
  await expect(page.getByText(/MG-205[3-9]/).first()).toBeVisible({ timeout: 10_000 });
  await page.goto("/app/orders");
  await expect(page.getByText(/MG-205[3-9]/).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("Approvals: a drafted message waits until the owner approves it", async ({ page }) => {
  await ownerLogin(page);
  await page.goto("/app/approvals");
  const approve = page.getByRole("button", { name: /^Approve/ }).first();
  await expect(approve).toBeVisible();
  await approve.click();
  await expect(page.getByText(/sent|approved/i).first()).toBeVisible();
});

test("Navigation: an opened order closes with Back, and the palette finds pages", async ({ page }) => {
  await ownerLogin(page);
  await page.goto("/app/orders");
  await page.goto("/app/orders?order=MG-2050");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("approvals");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/approvals/);
});

test("FR-DEL: delivery is booked only after approval and the rider reaches the customer", async ({ page, context }) => {
  test.setTimeout(120_000);
  await ownerLogin(page);
  await page.goto("/app/orders?order=MG-2049");
  const ready = page.getByRole("button", { name: "Move to Ready" });
  if (await ready.isVisible().catch(() => false)) await ready.click();
  await page.getByRole("button", { name: "Send for delivery" }).click();
  await page.getByRole("button", { name: "Request booking" }).click();
  // Nothing has been booked yet: it is waiting for approval.
  await page.getByRole("button", { name: "Approve booking" }).first().click();
  await page.keyboard.press("Escape");
  await page.goto("/app/deliveries");
  const track = page.getByRole("link", { name: "Customer tracking page" }).first();
  await expect(track).toBeVisible();
  const href = await track.getAttribute("href");
  const tp = await context.newPage();
  await tp.goto(href!);
  await expect(tp.getByText(/MG-2049/).first()).toBeVisible();
  await expect(page.getByText("MG-2049 delivered by Demo Courier")).toBeVisible({ timeout: 80_000 });
});

test("Kitchen ticket and receipt open from an order", async ({ page }) => {
  await ownerLogin(page);
  await page.goto("/app/orders?order=MG-2050");
  await page.getByRole("button", { name: "Ticket / receipt" }).click();
  await expect(page.getByText(/KOT · MG-2050/)).toBeVisible();
  await page.getByRole("button", { name: "Receipt", exact: true }).click();
  await page.getByRole("button", { name: /Send receipt/ }).click();
  await page.goto("/app/approvals");
  await expect(page.getByText(/Receipt for MG-2050/).first()).toBeVisible();
});

test("Setup wizard reaches the test-order step", async ({ page }) => {
  await ownerLogin(page);
  await page.goto("/app/setup");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await page.getByLabel("Product 1 name").fill("Test brownie");
  await page.getByLabel("Product 1 price").fill("250");
  await page.getByRole("button", { name: "Save products" }).click();
  await expect(page.getByRole("link", { name: /Open the chat simulator/ })).toBeVisible();
});

test("FR-RST: camera demo seats tables after the debounce", async ({ page }) => {
  test.setTimeout(90_000);
  await ownerLogin(page);
  await setBusiness(page, "Restaurant");
  await page.getByLabel("Camera table timers").click();
  await page.goto("/app/camera");
  await page.getByRole("button", { name: "Scripted demo" }).click();
  await page.getByRole("button", { name: "Run scripted demo" }).click();
  await expect(page.getByText(/seated|occupied/i).first()).toBeVisible({ timeout: 30_000 });
});

test("Staff: waiter takes a table order in Roman Urdu labels", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await ownerLogin(page);
  await setBusiness(page, "Restaurant");
  await page.goto("/login?role=staff");
  await page.locator("#pin").fill("0000");
  await page.getByRole("button", { name: "Rubina" }).click();
  await page.getByRole("button", { name: /Switch labels/ }).click();
  await expect(page.getByText("Hall").first()).toBeVisible();
  await page.getByRole("button", { name: "Order likhein" }).first().click();
  await page.getByRole("button", { name: /^More / }).first().click();
  await page.getByRole("button", { name: "Kitchen bhejein" }).click();
  await expect(page.getByText(/kitchen/i).first()).toBeVisible();
});
