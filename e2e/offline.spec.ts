import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";

let server: Server;
let origin: string;
let workerVersion = 0;
let voiceRequests = 0;

test.beforeAll(async () => {
  server = createServer(async (request, response) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (path.startsWith("/functions/v1/")) {
      voiceRequests++;
      response.setHeader("Content-Type", "application/json");
      response.end('{"transcript":"fixture response"}');
      return;
    }
    const contentTypes: Record<string, string> = {
      html: "text/html",
      js: "text/javascript",
      css: "text/css",
      webmanifest: "application/manifest+json",
      png: "image/png",
      webp: "image/webp",
      woff2: "font/woff2",
    };
    const file = path.includes(".") ? path : "/index.html";
    try {
      const content = await readFile(
        new URL(`../dist${file}`, import.meta.url),
      );
      response.setHeader(
        "Content-Type",
        contentTypes[file.split(".").at(-1)!] ?? "application/octet-stream",
      );
      response.setHeader("Cache-Control", "no-store");
      response.end(
        file === "/sw.js"
          ? Buffer.concat([
              content,
              Buffer.from(`\n// Test update ${workerVersion}\n`),
            ])
          : content,
      );
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function ready(page: Page, path = "/workout") {
  await page.goto(origin + path);
  await expect(page.getByText("Ready for offline use.")).toBeVisible();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
}

async function logSet(page: Page, reps: string) {
  await page.getByRole("button", { name: "Log set" }).click();
  await page.getByLabel("Reps", { exact: true }).fill(reps);
  await page.getByRole("button", { name: "Confirm set" }).click();
  await expect(page.getByText("Workout data saved.")).toBeVisible();
}

test("offline rehearsal preserves history and a terminal pain stop after reload", async ({
  page,
  context,
}) => {
  await ready(page, "/plan");
  await expect(
    page.getByRole("heading", { name: "Plan", exact: true }),
  ).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/You’re offline/)).toBeVisible();
  await expect(
    page.getByText("Machine chest press", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Go to Today" }).click();
  await page.getByRole("link", { name: "Start workout" }).click();
  await logSet(page, "9");

  await page.reload();
  await expect(
    page.getByRole("button", { name: "Resume workout" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Log set" })).toHaveCount(0);
  await page.getByRole("button", { name: "Resume workout" }).click();
  await expect(page.getByText("1 of 3 sets logged")).toBeVisible();
  await page.getByRole("button", { name: "Pain / Stop session" }).click();
  await expect(page.getByText("Workout data saved.")).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Session stopped" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "View summary" }).click();
  await page.getByRole("link", { name: "View history" }).click();
  await expect(page.getByText("9 reps", { exact: true })).toBeVisible();
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByText("9 reps", { exact: true })).toBeVisible();
});

test("storage_failure_visible and pain still latches in memory", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", {
      get: () => {
        throw new DOMException("Storage unavailable", "SecurityError");
      },
    });
  });
  await page.goto(origin + "/workout");
  await expect(page.getByRole("alert")).toContainText(
    "Workout data is unsaved",
  );
  await page.getByRole("button", { name: "Pain / Stop session" }).click();
  await expect(
    page.getByRole("heading", { name: "Session stopped" }),
  ).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: "Workout data is unsaved" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Retry saving" }),
  ).toBeVisible();
  await expect(page.getByText("Workout data saved.")).toHaveCount(0);
});

test("waiting worker stays put through active and paused sessions and preserves history on update", async ({
  page,
}) => {
  await ready(page);
  await logSet(page, "11");
  workerVersion++;
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });
  await page.waitForFunction(async () =>
    Boolean((await navigator.serviceWorker.ready).waiting),
  );
  const deferred = page.getByText(
    "Update ready. Finish the workout and save your data to install it.",
  );
  await expect(deferred).toBeVisible();
  await expect(page.getByRole("button", { name: "Update app" })).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Resume workout" }),
  ).toBeVisible();
  await expect(deferred).toBeVisible();
  await page.getByRole("button", { name: "Resume workout" }).click();
  await expect(page.getByText("Workout data saved.")).toBeVisible();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      IDBObjectStore.prototype.put = put;
      throw new DOMException("Test quota exceeded", "QuotaExceededError");
    };
  });
  await page.getByRole("button", { name: "End workout" }).click();
  await page.getByRole("button", { name: "Confirm end" }).click();
  await expect(page.getByText("11 reps", { exact: true })).toBeVisible();
  const update = page.getByRole("button", { name: "Update app" });
  await expect(page.getByRole("alert")).toContainText(
    "Workout data is unsaved",
  );
  await expect(deferred).toBeVisible();
  await expect(update).toHaveCount(0);
  await page.getByRole("button", { name: "Retry saving" }).click();
  await expect(update).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.dataset.beforeUpdate = "true";
  });
  await update.click();
  await expect(page.locator("html")).not.toHaveAttribute("data-before-update");
  await page.getByRole("link", { name: "View history" }).click();
  await expect(page.getByText("11 reps", { exact: true })).toBeVisible();
});

test("voice traffic is absent from CacheStorage and failed offline requests are never replayed", async ({
  page,
  context,
}) => {
  await ready(page, "/voice-test");
  const request = () =>
    page.evaluate(async () => {
      try {
        const response = await fetch("/functions/v1/command", {
          method: "POST",
          headers: { "X-Demo-Code": "offline-test-fixture" },
          body: "recording fixture",
        });
        return response.ok;
      } catch {
        return false;
      }
    });
  const before = voiceRequests;
  expect(await request()).toBe(true);
  await context.setOffline(true);
  expect(await request()).toBe(false);
  await context.setOffline(false);
  await page.reload();
  expect(voiceRequests).toBe(before + 1);
  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    const entries = (
      await Promise.all(
        names.map(async (name) => (await caches.open(name)).keys()),
      )
    ).flat();
    return { names, urls: entries.map(({ url }) => new URL(url).pathname) };
  });
  expect(cached.names.length).toBeGreaterThan(0);
  expect(
    cached.names.every((name) => name.startsWith("workbox-precache")),
  ).toBe(true);
  expect(cached.urls).toContain("/index.html");
  expect(cached.urls.some((url) => url.startsWith("/functions/"))).toBe(false);
});

test("a stale tab can stop for pain without overwriting another tab’s set", async ({
  page,
  context,
}) => {
  await ready(page);
  await expect(page.getByText("Workout data saved.")).toBeVisible();
  const stale = await context.newPage();
  await stale.addInitScript(() => {
    Object.defineProperty(window, "BroadcastChannel", { value: undefined });
    window.addEventListener("focus", (event) =>
      event.stopImmediatePropagation(),
    );
  });
  await stale.goto(origin + "/workout");
  await stale.getByRole("button", { name: "Resume workout" }).click();
  await expect(stale.getByText("Workout data saved.")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Resume workout" }).click();
  await logSet(page, "13");

  await stale.getByRole("button", { name: "Pain / Stop session" }).click();
  await expect(stale.getByText("Workout data saved.")).toBeVisible();
  await stale.reload();
  await expect(
    stale.getByRole("heading", { name: "Session stopped" }),
  ).toBeVisible();
  await stale.getByRole("link", { name: "View summary" }).click();
  await expect(stale.getByText("13 reps", { exact: true })).toBeVisible();

  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(
    page.getByRole("heading", { name: "Session stopped" }),
  ).toBeVisible();
});

test("the previous preview’s pain stop survives a preferences save and respects a clear", async ({
  page,
  context,
}) => {
  const settings = await context.newPage();
  await settings.goto(origin + "/settings");
  await settings.getByLabel("Coach audio preference").check();
  await expect(settings.getByText("Workout data saved.")).toBeVisible();

  await page.addInitScript(() =>
    sessionStorage.setItem("sunobhai-demo-pain-stop", "true"),
  );
  await page.goto(origin + "/workout");
  await expect(
    page.getByRole("heading", { name: "Session stopped" }),
  ).toBeVisible();
  await expect(page.getByText("Workout data saved.")).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Session stopped" }),
  ).toBeVisible();

  await settings.reload();
  await settings.getByRole("button", { name: "Clear demo data" }).click();
  await settings.getByRole("button", { name: "Confirm clear" }).click();
  await expect(settings.getByLabel("Coach audio preference")).not.toBeChecked();
  await expect(settings.getByText("Workout data saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Log set" })).toBeVisible();
});
