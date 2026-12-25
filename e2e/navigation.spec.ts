import { expect, test } from "@playwright/test";

test("all nine screens open through a manual workout journey", async ({
  page,
}) => {
  const main = page.getByRole("main");
  const heading = (name: string) =>
    main.getByRole("heading", { name, exact: true });
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await page.goto("/");
  await expect(heading("FitRaho")).toBeVisible();
  await page.getByLabel("Language").selectOption("hi-IN");
  await page.getByRole("link", { name: "Get started" }).click();
  await expect(heading("Onboarding")).toBeVisible();
  await page.getByLabel("Fri", { exact: true }).click();
  await page.getByRole("button", { name: "Preview plan" }).click();
  await expect(heading("Plan")).toBeVisible();
  await nav.getByRole("link", { name: "Today" }).click();
  await expect(heading("Today")).toBeVisible();
  const week = main.getByRole("list", { name: "Training week" });
  await expect(
    week.getByRole("listitem").filter({ hasText: "Train" }),
  ).toHaveCount(2);
  await page.getByRole("link", { name: "Start workout" }).click();
  await expect(heading("Workout")).toBeVisible();
  await page.getByRole("link", { name: "Adjust workout" }).click();
  await expect(heading("Adjustment")).toBeVisible();
  await page.getByRole("button", { name: "Confirm change" }).click();
  await expect(
    main.getByRole("heading", { name: "Dumbbell floor press" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Log set" }).click();
  await page.getByLabel("Reps", { exact: true }).fill("9");
  await page.getByRole("button", { name: "Confirm set" }).dblclick();
  await expect(main.getByText("1 of 3 sets logged")).toBeVisible();
  await expect(
    main.getByRole("status").filter({ hasText: "Rest timer running" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Today" }).click();
  await page.getByRole("link", { name: "Resume workout" }).click();
  await expect(main.getByText("1 of 3 sets logged")).toBeVisible();
  await page.getByRole("button", { name: "End workout" }).click();
  await page.getByRole("button", { name: "Confirm end" }).click();
  await expect(heading("Summary")).toBeVisible();
  await expect(main.getByText("9 reps")).toBeVisible();
  await nav.getByRole("link", { name: "History" }).click();
  await expect(heading("History")).toBeVisible();
  await page
    .getByRole("button", { name: "Correct dumbbell floor press" })
    .click();
  await page.getByLabel("Reps", { exact: true }).fill("10");
  await page.getByRole("button", { name: "Save correction" }).click();
  await expect(main.getByText("10 reps").first()).toBeVisible();
  await nav.getByRole("link", { name: "Settings" }).click();
  await expect(heading("Settings")).toBeVisible();
  await expect(page.getByLabel("Language")).toHaveValue("hi-IN");
  await page.getByRole("button", { name: "Clear demo data" }).click();
  await page.getByRole("button", { name: "Confirm clear" }).click();
  await nav.getByRole("link", { name: "History" }).click();
  await expect(main.getByText("No workouts yet")).toBeVisible();
});

test("a pain stop cancels an adjustment through browser history and reload", async ({
  page,
}) => {
  await page.goto("/workout");
  await page.getByRole("link", { name: "Adjust workout" }).click();
  await page.getByRole("button", { name: "Pain / Stop session" }).click();
  const stopped = page.getByRole("heading", { name: "Session stopped" });
  await expect(stopped).toBeVisible();
  await page.goBack();
  await expect(stopped).toBeVisible();
  await expect(page.getByRole("button", { name: "Log set" })).toHaveCount(0);
  await page.goForward();
  await expect(stopped).toBeVisible();
  await page.reload();
  await expect(stopped).toBeVisible();
  await page.goto("/adjustment");
  await expect(stopped).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Confirm change" }),
  ).toHaveCount(0);
});

test("the microphone exposes recording status and leaves a manual fallback", async ({
  page,
  context,
}) => {
  await page.goto("/workout");
  await page.getByRole("button", { name: "Enable microphone preview" }).click();
  await page.getByRole("button", { name: "Try microphone" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Recording (demo)" }),
  ).toBeVisible();
  await context.setOffline(true);
  await expect(
    page.getByRole("status").filter({ hasText: "You’re offline" }),
  ).toBeVisible();
  await context.setOffline(false);
  await expect(
    page.getByRole("button", { name: "Stop recording" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Try microphone" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Recording (demo)" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Stop recording" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Checking demo recording" }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("Log your set manually");
  await context.setOffline(true);
  await expect(
    page.getByRole("status").filter({ hasText: "You’re offline" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Log set" }).click();
  await expect(page.getByLabel("Reps", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pain / Stop session" }).click();
  await expect(
    page.getByRole("heading", { name: "Session stopped" }),
  ).toBeFocused();
  await expect(page.getByRole("button", { name: "Confirm set" })).toHaveCount(
    0,
  );
});

test("mobile navigation fits large text and retains visible keyboard focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 660 });
  await page.goto("/today");
  await page.addStyleTag({ content: "html { font-size: 200%; }" });
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Today" })).toBeFocused();
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "Today" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  for (const link of await nav.getByRole("link").all()) {
    const box = await link.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(48);
    expect(box?.width).toBeGreaterThanOrEqual(48);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await nav.getByRole("link", { name: "Plan" }).click();
  await expect(
    page.getByRole("heading", { name: "Plan", exact: true }),
  ).toBeFocused();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
});
