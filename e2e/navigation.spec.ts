import { expect, test } from "@playwright/test";

test("all nine screens open through a manual workout journey in Hindi", async ({
  page,
}) => {
  await page.clock.setFixedTime(Date.now());
  const main = page.getByRole("main");
  const heading = (name: string) =>
    main.getByRole("heading", { name, exact: true, level: 1 });
  const nav = page.getByRole("navigation", { name: "मुख्य नेविगेशन" });
  await page.goto("/");
  await expect(heading("FitRaho")).toBeVisible();
  await page
    .getByRole("combobox", { name: "Language", exact: true })
    .selectOption("hi-IN");
  await page.getByRole("link", { name: "शुरू करें" }).click();
  await expect(heading("अपनी ट्रेनिंग सेट करें")).toBeVisible();
  await page.getByLabel("शुक्र", { exact: true }).click();
  await page.getByRole("button", { name: "योजना देखें" }).click();
  await expect(heading("योजना")).toBeVisible();
  await nav.getByRole("link", { name: "आज" }).click();
  await expect(heading("आज")).toBeVisible();
  const week = main.getByRole("list", { name: "हफ़्ते की ट्रेनिंग" });
  await expect(
    week.getByRole("listitem").filter({ hasText: "ट्रेनिंग" }),
  ).toHaveCount(2);
  await page.getByRole("link", { name: "वर्कआउट शुरू करें" }).click();
  await expect(heading("वर्कआउट")).toBeVisible();
  await page.getByRole("link", { name: "वर्कआउट बदलें" }).click();
  await expect(heading("वर्कआउट में बदलाव")).toBeVisible();
  await page.getByRole("button", { name: "बदलाव की पुष्टि करें" }).click();
  await expect(
    main.getByRole("heading", { name: "डम्बल फ़्लोर प्रेस" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "सेट दर्ज करें" }).click();
  await page.getByLabel("दोहराव", { exact: true }).fill("9");
  await page.getByRole("button", { name: "सेट की पुष्टि करें" }).dblclick();
  await expect(main.getByText("3 में से 1 सेट दर्ज हैं")).toBeVisible();
  await expect(main.getByText("1:30", { exact: true })).toBeVisible();
  await expect(
    main.getByRole("status").filter({ hasText: "आराम का टाइमर चल रहा है" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "आज" }).click();
  await page.getByRole("link", { name: "वर्कआउट फिर शुरू करें" }).click();
  await expect(main.getByText("3 में से 1 सेट दर्ज हैं")).toBeVisible();
  await page.getByRole("button", { name: "वर्कआउट खत्म करें" }).click();
  await page.getByRole("button", { name: "खत्म करने की पुष्टि करें" }).click();
  await expect(heading("सारांश")).toBeVisible();
  await expect(main.getByText("9 दोहराव")).toBeVisible();
  await nav.getByRole("link", { name: "वर्कआउट इतिहास" }).click();
  await expect(heading("वर्कआउट इतिहास")).toBeVisible();
  await expect(
    main.getByRole("heading", { name: "पिछले वर्कआउट", level: 2 }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "डम्बल फ़्लोर प्रेस की एंट्री ठीक करें" })
    .click();
  await page.getByLabel("दोहराव", { exact: true }).fill("10");
  await page.getByRole("button", { name: "सुधार सेव करें" }).click();
  await expect(main.getByText("10 दोहराव").first()).toBeVisible();
  await nav.getByRole("link", { name: "सेटिंग्स" }).click();
  await expect(heading("सेटिंग्स")).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "भाषा", exact: true }),
  ).toHaveValue("hi-IN");
  await page.getByRole("button", { name: "डेमो का डेटा मिटाएँ" }).click();
  await page.getByRole("button", { name: "मिटाने की पुष्टि करें" }).click();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "History" })
    .click();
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
  await page.getByRole("button", { name: "Log set" }).click();
  await page.getByRole("button", { name: "Confirm set" }).click();
  await expect(page.getByRole("heading", { name: "Leg press" })).toBeVisible();
  await expect(page.getByText("Recording (demo)")).toHaveCount(0);
  await page.getByRole("button", { name: "Try microphone" }).click();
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
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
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

test("onboarding explains unsupported equipment and previews the corrected plan", async ({
  page,
}) => {
  await page.goto("/onboarding");
  await page.getByLabel("Machines", { exact: true }).uncheck();
  await page.getByLabel("Dumbbells", { exact: true }).uncheck();
  await page.getByLabel("Bench", { exact: true }).check();
  await page.getByLabel("Session duration").selectOption("45");
  await page.getByRole("button", { name: "Preview plan" }).click();
  await expect(page.getByRole("alert")).toContainText("A bench alone");
  await expect(page.getByLabel("Session duration")).toHaveValue("45");
  await page.getByLabel("Dumbbells", { exact: true }).check();
  await page.getByRole("button", { name: "Preview plan" }).click();
  await expect(page.getByText(/45 min target/)).toBeVisible();
  await expect(page.getByText(/36 min estimated/)).toBeVisible();
  await expect(page.getByText(/Awaiting professional review/)).toBeVisible();
  await expect(page.getByText("Machine chest press")).toHaveCount(0);
  await page.getByText("Dumbbell floor press", { exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Exercise source" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Go to Today" }).click();
  await page.getByRole("link", { name: "Start workout" }).click();
  await expect(
    page.getByRole("heading", { name: "Dumbbell floor press" }),
  ).toBeVisible();
});

test("editing the training week preserves the workout in progress", async ({
  page,
}) => {
  await page.goto("/workout");
  await page.getByRole("button", { name: "Log set" }).click();
  await page.getByLabel("Reps", { exact: true }).fill("8");
  await page.getByRole("button", { name: "Confirm set" }).click();
  await page.getByRole("link", { name: "Today" }).click();
  await page.getByRole("link", { name: "View weekly plan" }).click();
  await page.getByRole("link", { name: "Edit preferences" }).click();
  await page.getByLabel("Fri", { exact: true }).uncheck();
  await page.getByLabel("Machines", { exact: true }).uncheck();
  await page.getByLabel("Session duration").selectOption("20");
  await page.getByRole("button", { name: "Preview plan" }).click();
  await expect(page.getByText(/20 min target/)).toBeVisible();
  await page.getByRole("link", { name: "Go to Today" }).click();

  const week = page.getByRole("list", { name: "Training week" });
  await expect(
    week.getByRole("listitem").filter({ hasText: "Fri" }),
  ).toContainText("Rest");
  await expect(page.getByText("30 min target", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Resume workout" }).click();
  await expect(page.getByRole("heading", { name: "Leg press" })).toBeVisible();
  await expect(page.getByText("1 of 3 sets logged")).toBeVisible();
});
