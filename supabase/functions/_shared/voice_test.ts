import { Buffer } from "node:buffer";
import assert from "node:assert/strict";
import { parseSpeech } from "./input.ts";
import { handle, type Provider } from "./voice.ts";

const origin = "https://coach.example";
const endpoints = ["command", "speak"] as const;
const phrase = { locale: "en-IN", phraseId: "reps_logged", args: { reps: 12 } };

function wav(samples = 1) {
  const bytes = new Uint8Array(44 + samples * 2);
  const header = new DataView(bytes.buffer);
  for (const [offset, tag] of [
    [0, "RIFF"],
    [8, "WAVEfmt "],
    [36, "data"],
  ] as const)
    bytes.set(new TextEncoder().encode(tag), offset);
  header.setUint32(4, bytes.length - 8, true);
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true); // PCM
  header.setUint16(22, 1, true); // mono
  header.setUint32(24, 16000, true);
  header.setUint32(28, 32000, true);
  header.setUint16(32, 2, true); // bytes per frame
  header.setUint16(34, 16, true); // bits per sample
  header.setUint32(40, samples * 2, true);
  return bytes;
}

function command(bytes = wav(), type = "audio/wav") {
  const data = new FormData();
  data.set("audio", new Blob([bytes], { type }), "utterance.wav");
  data.set("locale", "hi-IN");
  data.set("requestId", "test-1");
  return data;
}

function post(
  body: BodyInit = JSON.stringify(phrase),
  code = "current",
  from = origin,
) {
  const headers = new Headers({ origin: from });
  if (code) headers.set("X-Demo-Code", code);
  if (typeof body === "string") headers.set("Content-Type", "application/json");
  return new Request(origin, { method: "POST", headers, body });
}

function fixture() {
  const settings = {
    origin,
    code: "current",
    url: "https://database.example",
    key: "private-key",
    dailyLimit: 500,
  };
  const events: string[] = [];
  const replies: unknown[] = [];
  const logs: string[] = [];
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  console.error = (...args) => logs.push(JSON.stringify(args));
  globalThis.fetch = async (url, init) => {
    assert.equal(url, settings.url + "/rest/v1/rpc/reserve_voice_quota");
    assert.equal(new Headers(init?.headers).get("apikey"), settings.key);
    const { bucket_name, daily_limit } = JSON.parse(String(init?.body));
    assert.equal(daily_limit, settings.dailyLimit);
    events.push(bucket_name);
    const result = replies.length ? replies.shift() : "ok";
    if (result instanceof Error) throw result;
    return result instanceof Response ? result : Response.json(result);
  };
  const provider: Provider = {
    async transcribe() {
      events.push("stt");
      return "private transcript";
    },
    async interpret() {
      events.push("llm");
      return { type: "unsupported" };
    },
    async speak() {
      events.push("tts");
      return wav();
    },
  };
  function send(
    endpoint: (typeof endpoints)[number],
    req = post(endpoint === "command" ? command() : undefined),
  ) {
    return handle(endpoint, req, settings, provider);
  }
  return {
    settings,
    events,
    replies,
    logs,
    provider,
    send,
    [Symbol.dispose]() {
      globalThis.fetch = originalFetch;
      console.error = originalError;
    },
  };
}

Deno.test("cors_preflight_is_free", async () => {
  using context = fixture();
  const { send, events } = context;
  for (const endpoint of endpoints) {
    const res = await send(
      endpoint,
      new Request(origin, { method: "OPTIONS", headers: { origin } }),
    );
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("access-control-allow-origin"), origin);
    assert.match(res.headers.get("access-control-allow-methods")!, /POST/);
    assert.match(
      res.headers.get("access-control-allow-headers")!,
      /x-demo-code/i,
    );
    assert.equal(res.headers.get("cache-control"), "no-store");
  }
  assert.deepEqual(events, []);
});

Deno.test("foreign_origin_is_rejected", async () => {
  using context = fixture();
  const { send, events } = context;
  for (const from of [origin + ".evil", "null", "", "http://localhost:5174"]) {
    const req = post(undefined, "current", from);
    const res = await send("speak", req);
    assert.equal(res.status, 403);
    assert(!res.headers.has("access-control-allow-origin"));
    assert(!req.bodyUsed);
  }
  assert.equal(
    (await send("command", new Request(origin, { headers: { origin } })))
      .status,
    405,
  );
  assert.deepEqual(events, []);
});

Deno.test("allowed_origin_errors_are_readable", async () => {
  using context = fixture();
  const { send, settings, events } = context;
  for (const endpoint of endpoints) {
    for (const code of ["", "invalid", "previous"]) {
      const req = post("malformed", code);
      const res = await send(endpoint, req);
      assert.equal(res.status, 401);
      assert.equal(res.headers.get("access-control-allow-origin"), origin);
      assert.equal(res.headers.get("cache-control"), "no-store");
      assert(!req.bodyUsed);
    }
  }
  assert.deepEqual(events, []);
  assert.equal((await send("command")).status, 200);
  events.length = 0;
  settings.code = "rotated";
  for (const endpoint of endpoints)
    assert.equal((await send(endpoint)).status, 401);
  settings.code = "";
  assert.equal((await send("speak", post(undefined, ""))).status, 401);
  assert.deepEqual(events, []);
});

Deno.test("reserves quota before each provider call", async () => {
  using context = fixture();
  const { send, events } = context;
  const data = command(wav(160000));
  data.set(
    "clarification",
    JSON.stringify({ intent: "shorten", missing: "minutes" }),
  );
  const result = await send("command", post(data));
  assert.equal(result.headers.get("access-control-allow-origin"), origin);
  assert.deepEqual(await result.json(), {
    requestId: "test-1",
    transcript: "private transcript",
    intent: { type: "unsupported" },
  });
  const speech = await send(
    "speak",
    post(undefined, "current", "http://localhost:5173"),
  );
  assert.equal(
    speech.headers.get("access-control-allow-origin"),
    "http://localhost:5173",
  );
  assert.equal(speech.headers.get("content-type"), "audio/wav");
  assert.equal(speech.headers.get("cache-control"), "no-store");
  assert.deepEqual(new Uint8Array(await speech.arrayBuffer()), wav());
  assert.deepEqual(events, [
    "command",
    "provider",
    "stt",
    "provider",
    "llm",
    "speak",
    "provider",
    "tts",
  ]);
});

Deno.test("blocks calls on quota or database errors", async () => {
  using context = fixture();
  const { send, replies, events, settings } = context;
  for (const endpoint of endpoints) {
    for (const [reply, status] of [
      ["rate_limit", 429],
      ["budget_exhausted", 402],
      [null, 503],
      [new Error("offline"), 503],
      [new Response('"ok"', { status: 500 }), 503],
    ] as const) {
      replies.push("ok", reply);
      const res = await send(endpoint);
      assert.equal(res.status, status);
      assert.equal(res.headers.get("access-control-allow-origin"), origin);
      assert.deepEqual(events.splice(0), [endpoint, "provider"]);
    }
    replies.push("rate_limit");
    assert.equal((await send(endpoint)).status, 429);
    assert.deepEqual(events.splice(0), [endpoint]);
  }
  replies.push("ok", "ok", "budget_exhausted");
  assert.equal((await send("command")).status, 402);
  assert.deepEqual(events.splice(0), [
    "command",
    "provider",
    "stt",
    "provider",
  ]);
  settings.key = "";
  assert.equal((await send("speak")).status, 503);
  assert.deepEqual(events, []);
});

Deno.test("rejects invalid uploads before reserving quota", async () => {
  using context = fixture();
  const { send, events } = context;
  for (const offset of [0, 4, 8, 12, 16, 20, 22, 24, 28, 32, 34, 36, 40]) {
    const bytes = wav();
    bytes[offset] ^= 1;
    assert.equal((await send("command", post(command(bytes)))).status, 400);
  }
  for (const data of [
    command(wav(0)),
    command(wav(160001)),
    command(wav().slice(0, 43)),
    command(wav(), "audio/webm"),
    command(wav().slice(0, 45)),
  ]) {
    assert.equal((await send("command", post(data))).status, 400);
  }
  for (const [field, value] of [
    ["locale", "xx"],
    ["requestId", " "],
    ["clarification", "null"],
    ["clarification", '{"intent":"shorten","missing":"reps"}'],
    ["history", "private"],
  ]) {
    const data = command();
    data.set(field, value);
    assert.equal((await send("command", post(data))).status, 400);
  }
  const duplicate = command();
  duplicate.append("locale", "en-IN");
  assert.equal((await send("command", post(duplicate))).status, 400);
  const declared = post(new Uint8Array(1000001));
  declared.headers.set("content-length", "1000001");
  assert.equal((await send("command", declared)).status, 413);
  // Supabase can stall if we reject a large upload from Content-Length alone.
  assert(declared.bodyUsed);
  const large = post(command(new Uint8Array(1000001)));
  large.headers.set("content-length", "10");
  assert.equal((await send("command", large)).status, 413);
  assert.equal((await send("command", post())).status, 400);
  assert.deepEqual(events, []);
});

Deno.test("speak uses the singular for one rep in English", async () => {
  const one = Response.json({ ...phrase, args: { reps: 1 } });
  assert.equal((await parseSpeech(one)).text, "1 rep logged");
  assert.equal(
    (await parseSpeech(Response.json(phrase))).text,
    "12 reps logged",
  );
});

Deno.test("speak rejects custom text and invalid rep counts", async () => {
  using context = fixture();
  const { send, events } = context;
  for (const value of [
    null,
    [],
    { ...phrase, locale: "en-US" },
    { ...phrase, phraseId: "custom" },
    { ...phrase, text: "custom" },
    ...[-1, 0, 1.5, 101, "12"].map((reps) => ({ ...phrase, args: { reps } })),
    { ...phrase, args: { reps: 12, text: "extra" } },
  ]) {
    assert.equal(
      (await send("speak", post(JSON.stringify(value)))).status,
      400,
    );
  }
  assert.equal((await send("speak", post("{"))).status, 400);
  assert.equal((await send("speak", post(command()))).status, 400);
  assert.equal((await send("speak", post("a".repeat(5000)))).status, 413);
  assert.deepEqual(events, []);
});

Deno.test("hides provider errors and skips retries", async () => {
  using context = fixture();
  const { send, events, provider, logs } = context;
  provider.interpret = async () => {
    throw new Error("private transcript current private-key audio");
  };
  const result = await send("command");
  assert.equal(result.status, 503);
  assert.deepEqual(await result.json(), { error: "unavailable" });
  assert.deepEqual(events.splice(0), [
    "command",
    "provider",
    "stt",
    "provider",
  ]);
  assert(logs.length);
  assert.doesNotMatch(logs.join(), /private|current|audio/);
  for (const text of [" ", "a".repeat(501)]) {
    provider.transcribe = async () => text;
    assert.equal((await send("command")).status, 503);
    assert.deepEqual(events.splice(0), ["command", "provider"]);
  }
});

Deno.test("blocks calls without a budget or provider", async () => {
  using context = fixture();
  const { settings, send, events } = context;
  assert.equal((await handle("speak", post(), settings)).status, 503);
  settings.dailyLimit = 0;
  assert.equal((await send("speak")).status, 402);
  assert.equal(
    (await handle("command", post(command()), settings)).status,
    402,
  );
  assert(!events.includes("provider"));
});

Deno.test("skips interpretation when transcription times out", async () => {
  using context = fixture();
  const { provider, send, events } = context;
  provider.transcribe = async (_audio, _locale, signal) => {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("late")), 13000);
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
    events.push("aborted");
    return "late";
  };
  const res = await send("command");
  assert.equal(res.status, 503);
  assert.deepEqual(events, ["command", "provider", "aborted"]);
});

Deno.test("preserves case in multipart boundaries", async () => {
  using context = fixture();
  const original = post(command());
  const type = original.headers.get("content-type")!;
  const boundary = type.split("boundary=")[1];
  const bytes = await original.bytes();
  const body = Buffer.from(
    Buffer.from(bytes).toString("latin1").replaceAll(boundary, "AaBbMixedCase"),
    "latin1",
  );
  original.headers.set("content-type", type.replace(boundary, "AaBbMixedCase"));
  const req = new Request(origin, {
    method: "POST",
    headers: original.headers,
    body,
  });
  assert.equal((await context.send("command", req)).status, 200);
});
