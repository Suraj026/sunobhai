import { afterEach, expect, test, vi } from "vitest";
import { requestCommand, requestSpeech, setDemoCode } from "./client";

const signal = new AbortController().signal;
const command = () =>
  requestCommand(new Blob(["audio"]), "en-IN", "test", signal);
afterEach(() => {
  setDemoCode("");
  vi.unstubAllGlobals();
});

test("requires in-memory access and refuses stale, malformed or unbounded command results", async () => {
  const post = vi.fn();
  vi.stubGlobal("fetch", post);
  await expect(command()).rejects.toThrow();
  expect(post).not.toHaveBeenCalled();
  setDemoCode("temporary");
  const good = {
    requestId: "test",
    transcript: "8 reps",
    intent: { type: "log_set", reps: 8 },
  };
  for (const data of [
    null,
    {},
    { ...good, requestId: "old" },
    ...[" ", 12, "a".repeat(501)].map((transcript) => ({
      ...good,
      transcript,
    })),
    { ...good, intent: { type: "log_set", reps: 0 } },
    { ...good, intent: { type: "log_set", reps: 9, load: 10 } },
  ]) {
    post.mockResolvedValueOnce(Response.json(data));
    await expect(command()).rejects.toThrow();
  }
  post.mockResolvedValueOnce(Response.json(good));
  await expect(command()).resolves.toEqual(good);
});

test("rejects provider errors, empty audio and incorrect media types", async () => {
  setDemoCode("temporary");
  for (const response of [
    new Response("private", { status: 402 }),
    new Response("text"),
    new Response("", { headers: { "Content-Type": "audio/wav" } }),
  ]) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    await expect(
      requestSpeech("en-IN", "reps_heard", { reps: 8 }, signal),
    ).rejects.toThrow();
  }
});

test("keeps the deadline active while reading the speech body", async () => {
  setDemoCode("temporary");
  const deadline = new AbortController();
  const timeout = vi
    .spyOn(AbortSignal, "timeout")
    .mockReturnValue(deadline.signal);
  vi.stubGlobal("fetch", async (_url: string, options: RequestInit) => ({
    ok: true,
    blob: async () => {
      deadline.abort(new DOMException("Timed out", "TimeoutError"));
      options.signal?.throwIfAborted();
      return new Blob(["audio"], { type: "audio/wav" });
    },
  }));
  try {
    const speech = requestSpeech("en-IN", "reps_heard", { reps: 8 }, signal);
    await expect(speech).rejects.toMatchObject({ name: "TimeoutError" });
    expect(signal.aborted).toBe(false);
  } finally {
    timeout.mockRestore();
  }
});

test("sends only the clarification pair and rejects mismatched or incomplete answers", async () => {
  setDemoCode("temporary");
  const pending = { intent: "shorten", missing: "minutes" } as const;
  for (const [intent, expected] of [
    [
      { type: "log_set", reps: 10 },
      { type: "unsupported", reps: null },
    ],
    [
      { type: "shorten", minutes: null },
      { type: "unsupported", reps: null },
    ],
    [
      { type: "shorten", minutes: 10 },
      { type: "shorten", minutes: 10 },
    ],
  ]) {
    vi.stubGlobal("fetch", async (_url: string, request: RequestInit) => {
      expect((request.body as FormData).get("clarification")).toBe(
        JSON.stringify(pending),
      );
      return Response.json({ requestId: "test", transcript: "ten", intent });
    });
    const audio = new Blob(["clip"], { type: "audio/wav" });
    await expect(
      requestCommand(audio, "en-IN", "test", signal, pending),
    ).resolves.toMatchObject({ intent: expected });
  }
});

test("surfaces an HTTP rejection without reading a command from its body", async () => {
  setDemoCode("temporary");
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json(
        {
          requestId: "test",
          transcript: "8 reps",
          intent: { type: "log_set", reps: 8 },
        },
        { status: 403 },
      ),
    ),
  );
  await expect(command()).rejects.toMatchObject({ status: 403 });
});
