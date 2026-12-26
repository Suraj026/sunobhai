import { expect, test, type Page } from "@playwright/test";
import type { WorkoutSnapshot } from "../src/storage/workout-store";

function savedWorkout(page: Page) {
  return page.evaluate(
    () =>
      new Promise<WorkoutSnapshot>((resolve, reject) => {
        const open = indexedDB.open("sunobhai");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const transaction = db.transaction("workout");
          transaction.oncomplete = () => db.close();
          const read = transaction.objectStore("workout").get("snapshot");
          read.onerror = () => reject(read.error);
          read.onsuccess = () => resolve(read.result);
        };
      }),
  );
}

test("a Tamil language change keeps the active exercise and saves local-digit reps", async ({
  page,
  context,
}) => {
  await page.goto("/onboarding");
  await expect(page.getByText("Ready for offline use.")).toBeVisible();
  await page.getByRole("button", { name: "Preview plan" }).click();
  await expect(page.getByText("Workout data saved.")).toBeVisible();
  await page.getByRole("link", { name: "Go to Today" }).click();
  await page.getByRole("link", { name: "Start workout" }).click();
  await expect(page.getByText("Workout data saved.")).toBeVisible();
  await context.setOffline(true);
  await expect(
    page.getByRole("heading", { name: "Machine chest press" }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Language", exact: true })
    .selectOption("ta-IN");
  await expect(page.locator("html")).toHaveAttribute("lang", "ta-IN");
  await expect(
    page.getByRole("heading", { name: "மெஷின் செஸ்ட் பிரஸ்" }),
  ).toBeVisible();
  await expect(page.getByText("பயிற்சித் தரவு சேமிக்கப்பட்டது.")).toBeVisible();
  await page
    .getByRole("button", { name: "செட்டைப் பதிவு செய்", exact: true })
    .click();
  const reps = page.getByLabel("முறை", { exact: true });
  await reps.fill("௧௦௧");
  await page.getByRole("button", { name: "செட்டை உறுதிசெய்" }).click();
  expect(
    await reps.evaluate((input: HTMLInputElement) => input.validationMessage),
  ).toContain("முழு எண்ணை");
  await reps.fill("௯");
  await page.getByRole("button", { name: "செட்டை உறுதிசெய்" }).click();
  await expect(page.getByRole("heading", { name: "லெக் பிரஸ்" })).toBeVisible();
  await expect(page.getByText("பயிற்சித் தரவு சேமிக்கப்பட்டது.")).toBeVisible();
  const before = await savedWorkout(page);
  expect(before.plan?.id).toBeTruthy();
  expect(before.sessions[0].sets[0].reps).toBe(9);
  await page
    .getByRole("combobox", { name: "மொழி", exact: true })
    .selectOption("gu-IN");
  await expect(page.getByRole("heading", { name: "લેગ પ્રેસ" })).toBeVisible();
  await expect(page.getByText("3માંથી 1 સેટ નોંધાયો છે")).toBeVisible();
  await expect(page.getByText("વર્કઆઉટનો ડેટા સાચવ્યો છે.")).toBeVisible();
  const after = await savedWorkout(page);
  expect(after.locale).toBe("gu-IN");
  expect(after.plan).toEqual(before.plan);
  expect(after.sessions).toEqual(before.sessions);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "gu-IN");
  await page.getByRole("button", { name: "વર્કઆઉટ ફરી શરૂ કરો" }).click();
  await expect(page.getByRole("heading", { name: "લેગ પ્રેસ" })).toBeVisible();
  await page.getByRole("button", { name: "દર્દ / સત્ર રોકો" }).click();
  await expect(page.getByRole("alert")).toContainText("ફરી શરૂ કરી શકાતું નથી");
  await page.getByRole("link", { name: "સારાંશ જુઓ" }).click();
  await expect(page.getByText("9 વાર", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "અગાઉના વર્કઆઉટ જુઓ" }).click();
  await page.getByRole("button", { name: "મશીન ચેસ્ટ પ્રેસની નોંધ સુધારો" }).click();
  await page.getByLabel("કેટલી વાર", { exact: true }).fill("૧૦");
  await page.getByRole("button", { name: "સુધારો સાચવો" }).click();
  await expect(page.getByText("10 વાર", { exact: true })).toBeVisible();
});

test("changing locale clears the pending microphone preview", async ({
  page,
}) => {
  await page.goto("/workout");
  await page.getByRole("button", { name: "Enable microphone preview" }).click();
  await page.getByRole("button", { name: "Try microphone" }).click();
  await page.getByRole("button", { name: "Stop recording" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Checking demo recording" }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Language", exact: true })
    .selectOption("hi-IN");
  await expect(page.getByRole("button", { name: "माइक आज़माएँ" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("the four Indic interfaces load their fonts and fit a narrow viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  for (const [code, label, nextLabel, family, sample] of [
    ["hi-IN", "Language", "भाषा", "Devanagari", "शुरू करें"],
    ["mr-IN", "भाषा", "भाषा", "Devanagari", "सुरुवात करा"],
    ["gu-IN", "भाषा", "ભાષા", "Gujarati", "શરૂ કરો"],
    ["ta-IN", "ભાષા", "மொழி", "Tamil", "தொடங்குங்கள்"],
  ]) {
    await page
      .getByRole("combobox", { name: label, exact: true })
      .selectOption(code);
    await expect(page.locator("html")).toHaveAttribute("lang", code);
    await expect(
      page.getByRole("combobox", { name: nextLabel, exact: true }),
    ).toHaveValue(code);
    await expect(
      page.getByRole("link", { name: sample, exact: true }),
    ).toBeVisible();
    const font = await page.evaluate(
      async ({ family, sample }) => {
        const faces = await document.fonts.load(
          `650 16px "Noto Sans ${family} Variable"`,
          sample,
        );
        return {
          loaded: faces.some((face) => face.status === "loaded"),
          used: getComputedStyle(document.documentElement).fontFamily.includes(
            `Noto Sans ${family} Variable`,
          ),
          fits: document.documentElement.scrollWidth <= innerWidth,
        };
      },
      { family, sample },
    );
    expect(font).toEqual({ loaded: true, used: true, fits: true });
  }
  await page.getByRole("link", { name: "மாதிரியைப் பார்", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "முதன்மை வழிசெலுத்தல்" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "இன்று" })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
