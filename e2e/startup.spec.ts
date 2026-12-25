import { expect, test } from "@playwright/test";

test("boots FitRaho and can open onboarding", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "FitRaho" })).toBeVisible();
  await expect(
    page.getByRole("banner").getByRole("link", { name: "FitRaho" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Get started" }).click();
  await expect(page.getByRole("heading", { name: "Onboarding" })).toBeVisible();
});

test("loads and refreshes a deep link in a secure context", async ({
  page,
}) => {
  const response = await page.goto("/settings");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  expect(await page.evaluate(() => window.isSecureContext)).toBe(true);
});
