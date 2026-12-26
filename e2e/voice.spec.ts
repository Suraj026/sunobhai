import { readFileSync } from "node:fs";
import { test, expect, type Request } from "@playwright/test";
import { validateWav } from "../supabase/functions/_shared/input";
// Keep the voice API interception independent of the offline worker.
test.use({ serviceWorkers: "block" });

test("browser capture, rejected playback, replay and mic interruption", async ({
  page,
  browserName,
}) => {
  test.setTimeout(45000);
  await page.addInitScript(
    (tone) => {
      // Linux WebKit lacks MediaRecorder. Feed a synthetic AAC tone through its real decoder.
      if (tone && typeof MediaRecorder === "undefined") {
        Object.defineProperty(window, "MediaRecorder", {
          value: class {
            static isTypeSupported(type: string) {
              return type.startsWith("audio/mp4");
            }
            state = "inactive";
            ondataavailable?: (e: { data: Blob }) => void;
            onstop?: () => void;
            start() {
              this.state = "recording";
            }
            stop() {
              this.state = "inactive";
              const data = new Blob([new Uint8Array(tone)], {
                type: "audio/mp4",
              });
              queueMicrotask(() => {
                this.ondataavailable?.({ data });
                this.onstop?.();
              });
            }
          },
        });
      }
      // WebKit omits file bytes from Playwright's intercepted multipart body.
      const send = window.fetch;
      window.fetch = (url, init) => {
        if (init?.body instanceof FormData)
          Reflect.set(window, "clip", init.body.get("audio"));
        return send(url, init);
      };
      const urls = new Set<string>();
      const create = URL.createObjectURL;
      const revoke = URL.revokeObjectURL;
      URL.createObjectURL = (blob) => {
        const url = create(blob);
        urls.add(url);
        document.body.dataset.urls = String(urls.size);
        return url;
      };
      URL.revokeObjectURL = (url) => {
        revoke(url);
        urls.delete(url);
        document.body.dataset.urls = String(urls.size);
      };
      const devices = navigator.mediaDevices;
      Object.defineProperty(navigator, "mediaDevices", { value: devices });
      devices.getUserMedia = async () => {
        const context = new AudioContext();
        const source = context.createOscillator();
        const mic = context.createMediaStreamDestination();
        source.connect(mic);
        source.start();
        await context.resume();
        const track = mic.stream.getAudioTracks()[0];
        const stop = track.stop.bind(track);

        track.stop = () => {
          stop();
          void context.close();
        };
        Reflect.set(window, "track", track);
        return mic.stream;
      };
    },
    browserName === "webkit" ? [...readFileSync("e2e/tone.m4a")] : null,
  );
  let audio: Buffer;
  let attempts = 0;
  let budgetExhausted = false;
  let locale = "en-IN";
  let needsClarification = false;
  await page.route("**/functions/v1/**", async (route) => {
    const req = route.request();
    expect(req.headers()["x-demo-code"]).toBe("test");
    if (req.url().endsWith("/command")) {
      const data = await new Response(new Uint8Array(req.postDataBuffer()!), {
        headers: { "Content-Type": req.headers()["content-type"] },
      }).formData();
      audio = Buffer.from(
        await page.evaluate(async () =>
          Array.from(
            new Uint8Array(await Reflect.get(window, "clip").arrayBuffer()),
          ),
        ),
      );
      expect(validateWav(audio)).toBe(true);
      expect(audio.subarray(44).some((byte) => byte !== 0)).toBe(true);
      expect(data.get("locale")).toBe(locale);
      await route.fulfill({
        json: {
          requestId: data.get("requestId"),
          transcript: "eight reps",
          intent: needsClarification
            ? { type: "unsupported", reps: null }
            : { type: "log_set", reps: 8 },
        },
      });
    } else {
      expect(req.postDataJSON()).toEqual({
        locale,
        phraseId: "reps_heard",
        args: { reps: 8 },
      });
      if (budgetExhausted) {
        await route.fulfill({
          status: 402,
          json: { error: "budget_exhausted" },
        });
        return;
      }
      // A corrupt first clip makes the browser's actual play() promise reject.
      await route.fulfill({
        contentType: "audio/wav",
        body: ++attempts === 1 ? Buffer.from("broken") : audio,
      });
    }
  });
  await page.goto("/voice-test");
  await page.getByLabel("Demo code").fill("test", { timeout: 4000 });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Record").click();
  await expect(button("Send")).toBeVisible();
  // Let the actual browser encoder produce enough audio for interruption.
  await page.waitForTimeout(1200);
  await button("Send").click();
  const body = page.locator("body");
  await expect
    .poll(() => page.evaluate(() => Reflect.get(window, "track").readyState))
    .toBe("ended");
  await expect(page.getByText("eight reps", { exact: true })).toBeVisible();
  await expect(page.getByText("I heard 8 reps.")).toBeVisible();
  await expect(button("Replay")).toBeVisible();
  await expect(body).toHaveAttribute("data-urls", "0");
  // Simulate an autoplay policy that refuses the next valid clip.
  await page.evaluate(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      HTMLMediaElement.prototype.play = play;
      return Promise.reject(
        new DOMException("Gesture required", "NotAllowedError"),
      );
    };
  });
  await button("Replay").click();
  await expect(page.getByRole("status")).toContainText("Replay");
  await button("Replay").click();
  await expect(page.getByRole("status")).toContainText("Playing");
  expect(attempts).toBe(2);
  await button("Record").click();
  await expect(body).toHaveAttribute("data-urls", "0");
  await expect(button("Send")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Playing", {
    timeout: 16000,
  });
  await expect(page.getByRole("status")).toContainText("Playback complete", {
    timeout: 12000,
  });
  await expect(body).toHaveAttribute("data-urls", "0");
  await expect(page.getByRole("status")).toContainText("ms to audio");
  await button("Record").click();
  await expect(button("Send")).toBeVisible();
  await button("Cancel").click();
  await expect
    .poll(() => page.evaluate(() => Reflect.get(window, "track").readyState))
    .toBe("ended");
  budgetExhausted = true;
  await button("Record").click();
  await expect(button("Send")).toBeVisible();
  await page.waitForTimeout(1200);
  await button("Send").click();
  await expect(page.getByRole("status")).toHaveText("Voice budget exhausted.");
  await expect(page.getByText("I heard 8 reps.")).toBeVisible();
  await expect(button("Replay")).toHaveCount(0);
  budgetExhausted = false;
  await button("Record").click();
  await expect(button("Send")).toBeVisible();
  await page.waitForTimeout(1200);
  await button("Send").click();
  await expect(page.getByRole("status")).toContainText("Playing");
  await expect(body).toHaveAttribute("data-urls", "1");
  const language = page.getByRole("combobox", {
    name: "Language",
    exact: true,
  });
  await language.selectOption("mr-IN");
  await expect(body).toHaveAttribute("data-urls", "0");
  await expect(page.getByText("eight reps", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({ hasText: "Playing" }),
  ).toHaveCount(0);
  await expect(page.getByLabel("डेमो कोड")).toHaveValue("test");

  locale = "mr-IN";
  needsClarification = true;
  await button("रेकॉर्ड करा").click();
  await expect(button("पाठवा")).toBeVisible();
  await page.waitForTimeout(1200);
  await button("पाठवा").click();
  const clarification = page.getByText("आवर्तनांची एकच संख्या सांगा.", {
    exact: true,
  });
  await expect(clarification).toBeVisible();
  await page
    .getByRole("combobox", { name: "भाषा", exact: true })
    .selectOption("en-IN");
  await expect(clarification).toHaveCount(0);
  await expect(page.getByText("eight reps", { exact: true })).toHaveCount(0);

  locale = "en-IN";
  needsClarification = false;
  let releaseSpeech: () => void = () => {};
  const stalledSpeech = new Promise<void>(
    (resolve) => (releaseSpeech = resolve),
  );
  await page.route(
    "**/functions/v1/speak",
    async (route) => {
      await stalledSpeech;
      await route
        .fulfill({ contentType: "audio/wav", body: audio })
        .catch(() => {});
    },
    { times: 1 },
  );
  try {
    await button("Record").click();
    await expect(button("Send")).toBeVisible();
    await page.waitForTimeout(1200);
    const speech = (request: Request) =>
      request.method() === "POST" &&
      request.url().endsWith("/functions/v1/speak");
    const pending = page.waitForRequest(speech);
    await button("Send").click();
    await pending;
    await expect(
      page.getByText("Preparing speech…", { exact: true }),
    ).toBeVisible();
    const canceled = page.waitForEvent("requestfailed", speech);
    await language.selectOption("mr-IN");
    await canceled;
    await expect(
      page.getByText("Preparing speech…", { exact: true }),
    ).toHaveCount(0);
    await expect(body).toHaveAttribute("data-urls", "0");
  } finally {
    releaseSpeech();
  }

  await page
    .getByRole("combobox", { name: "भाषा", exact: true })
    .selectOption("hi-IN");
  await page.route("**/functions/v1/command", (route) => route.abort(), {
    times: 1,
  });
  await button("रिकॉर्ड करें").click();
  await expect(button("भेजें")).toBeVisible();
  // Give the encoder time to produce a clip before simulating a failed upload.
  await page.waitForTimeout(1200);
  const failedUpload = page.waitForEvent(
    "requestfailed",
    (request) =>
      request.method() === "POST" && request.url().endsWith("/command"),
  );
  await button("भेजें").click();
  await failedUpload;
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "आवाज़ का जवाब नहीं मिला। फिर कोशिश करें।" }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "भाषा", exact: true })
    .selectOption("en-IN");
  await expect(
    page.getByText("Workout data saved.", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Demo code")).toHaveValue("");
});
