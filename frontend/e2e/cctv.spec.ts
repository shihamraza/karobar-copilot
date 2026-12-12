import { expect, test, type Page } from "@playwright/test";
import { ownerLogin, setBusiness, trackErrors } from "./helpers";

// Live camera mode of the optional CCTV module (FR-RST-1…12, AC-9). Runs in the "camera" project:
// Chromium's fake camera, permission auto-accepted, nothing leaves the browser.

async function openCamera(page: Page, detector: "fake" | "browser") {
  await ownerLogin(page);
  await setBusiness(page, "Restaurant");
  await page.getByLabel("Camera table timers").click();
  await page.goto(`/app/camera?detector=${detector}`);
}

test("consent first, then occupied after N checks, staff ping on /staff, tap stops the timer (AC-9)", async ({ page, context }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  await openCamera(page, "fake");
  await page.getByLabel("Demo timings").click();

  // Consent first: nothing starts until the dialog's Start camera.
  await page.getByRole("button", { name: "Start camera" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Nothing is recorded or saved, and no faces are recognised");
  await expect(page.getByTestId("live-pill")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Start camera" }).click();
  await expect(page.getByTestId("live-pill")).toContainText("LIVE · not recorded");

  // FR-RST-5: arriving k/N, then occupied.
  const zone = page.getByTestId("zone-2");
  await expect(zone).toHaveAttribute("data-phase", "arriving", { timeout: 20_000 });
  await expect(zone).toHaveAttribute("data-phase", "occupied", { timeout: 20_000 });
  await expect(zone).toContainText("1 guest");

  // The waiter screen in a second window (BroadcastChannel) follows the camera to the restaurant.
  const staff = await context.newPage();
  await staff.goto("/login?role=staff");
  await staff.locator("#pin").fill("0000");
  await staff.getByRole("button", { name: "Rubina" }).click({ timeout: 15_000 });

  // Staff ping at 0:20 (demo timings).
  const banner = staff.getByTestId("cctv-ping-2");
  await expect(banner).toBeVisible({ timeout: 40_000 });
  await expect(banner).toContainText(/Table 2 · 1 guest · waiting 0:2\d · nobody yet/);

  // The waiter can also look at the live camera tables on their own device (read-only mirror).
  await expect(staff.getByRole("region", { name: "Live camera tables" })).toBeVisible({ timeout: 10_000 });
  await expect(staff.getByTestId("cctv-live-2")).toContainText("Table 2");

  // The tap stops the timer and is recorded against Rubina (FR-RST-7, FR-RST-10).
  await banner.getByRole("button", { name: "I'm on it" }).click();
  await expect(banner).toHaveCount(0);
  await expect(page.getByTestId("table-card-2")).toContainText(/attended by Rubina/i, { timeout: 10_000 });
  await expect(zone).toContainText("attended by Rubina");
  await expect(page.getByTestId("cctv-log")).toContainText("attended by Rubina");
  await expect(page.getByTestId("attend-stats")).toContainText("(1 today)");

  await page.getByRole("button", { name: "Stop camera" }).click();
  await expect(page.getByTestId("live-pill")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the on-device detector loads from /models with no CDN and runs", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  const external: string[] = [];
  // The model and WASM must come from our own server. (Web fonts are the app's, not the module's.)
  page.on("request", (r) => { const u = new URL(r.url()); if (!["localhost", "127.0.0.1"].includes(u.hostname) && /\.(tflite|wasm|js)$|mediapipe|tfhub|kaggle|jsdelivr|unpkg/.test(r.url())) external.push(r.url()); });
  await openCamera(page, "browser");
  await page.getByRole("button", { name: "Start camera" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Start camera" }).click();
  await expect(page.getByTestId("live-pill")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Detector: on-device")).toBeVisible();
  await expect(page.getByText(/^[1-9]\d* fps$/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("alert").filter({ hasText: /didn't load|stopped/ })).toHaveCount(0);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test("the scripted demo is still there as the fallback", async ({ page }) => {
  test.setTimeout(60_000);
  await openCamera(page, "fake");
  await page.getByLabel("Source").selectOption("scripted");
  await page.getByRole("button", { name: "Run scripted demo" }).click();
  await expect(page.getByTestId("zone-2")).toHaveAttribute("data-phase", "occupied", { timeout: 30_000 });
});
