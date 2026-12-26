import { sarvam } from "./sarvam.ts";
import {
  forClarification,
  parseCommand,
  parseIntent,
  parseSpeech,
  unsupported,
  type CommandIntent,
} from "./input.ts";
import { detectPain } from "./pain.ts";

type Endpoint = "command" | "speak";
type Command = Awaited<ReturnType<typeof parseCommand>>;
type Speech = Awaited<ReturnType<typeof parseSpeech>>;
export interface Provider {
  transcribe(
    audio: Uint8Array<ArrayBuffer>,
    locale: Command["locale"],
    signal: AbortSignal,
  ): Promise<string>;
  interpret(
    transcript: string,
    clarification: Command["clarification"],
    signal: AbortSignal,
  ): Promise<object>;
  speak(input: Speech, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>>;
}

function settings() {
  return {
    code: Deno.env.get("DEMO_CODE"),
    origin: Deno.env.get("WEB_ORIGIN"),
    url: Deno.env.get("SUPABASE_URL"),
    key: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    dailyLimit: Number(Deno.env.get("DAILY_PROVIDER_LIMIT") ?? 0),
  };
}

class Problem {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {}
}

async function reserve(
  bucket: Endpoint | "provider",
  config: ReturnType<typeof settings>,
  signal: AbortSignal,
) {
  const { url, key, dailyLimit } = config;
  if (!url || !key || !Number.isInteger(dailyLimit) || dailyLimit < 0)
    throw new Error();
  signal.throwIfAborted();
  const res = await fetch(url + "/rest/v1/rpc/reserve_voice_quota", {
    method: "POST",
    redirect: "error",
    signal,
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ bucket_name: bucket, daily_limit: dailyLimit }),
  });
  if (!res.ok) throw new Error();
  const status = await res.json();
  if (status === "rate_limit") throw new Problem(429, status);
  if (status === "budget_exhausted") throw new Problem(402, status);
  if (status !== "ok") throw new Error();
  signal.throwIfAborted();
}

async function readInput(endpoint: Endpoint, req: Request) {
  const type = req.headers.get("content-type") ?? "";
  const expected =
    endpoint === "command" ? "multipart/form-data" : "application/json";
  const limit = endpoint === "command" ? 1_000_000 : 4096;
  const tooLarge = new Problem(413, "too_large");
  try {
    if (!req.body) throw new Error();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let length = 0;
    for await (const chunk of req.body) {
      length += chunk.length;
      if (length > limit) throw tooLarge;
      chunks.push(chunk);
    }
    if (type.split(";")[0].trim().toLowerCase() !== expected) throw new Error();
    const body = new Response(new Blob(chunks), {
      headers: { "Content-Type": type },
    });
    return await (endpoint === "command"
      ? parseCommand(body)
      : parseSpeech(body));
  } catch (error) {
    if (error === tooLarge) throw error;
    throw new Problem(400, "invalid_input");
  }
}

export async function handle(
  endpoint: Endpoint,
  req: Request,
  config: ReturnType<typeof settings> & { sarvamKey?: string } = {
    ...settings(),
    sarvamKey: Deno.env.get("SARVAM_API_KEY"),
  },
  provider?: Provider,
) {
  const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
  const fail = (status: number, error: string) =>
    Response.json({ error }, { headers, status });
  const origin = req.headers.get("Origin");
  if (
    !origin ||
    (origin !== "http://localhost:5173" &&
      !(origin.startsWith("https://") && origin === config.origin))
  )
    return fail(403, "forbidden_origin");
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type, X-Demo-Code");
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return fail(405, "method_not_allowed");
  if (!config.code || req.headers.get("X-Demo-Code") !== config.code)
    return fail(401, "unauthorized");

  try {
    const input = await readInput(endpoint, req);
    const signal = AbortSignal.any([req.signal, AbortSignal.timeout(12000)]);
    await reserve(endpoint, config, signal);
    if (config.dailyLimit === 0) return fail(402, "budget_exhausted");
    if (!provider && config.sarvamKey) provider = sarvam(config.sarvamKey);
    if (!provider) return fail(503, "unavailable");
    await reserve("provider", config, signal);
    if ("audio" in input) {
      const transcript = await provider.transcribe(
        input.audio,
        input.locale,
        signal,
      );
      if (
        typeof transcript !== "string" ||
        !transcript.trim() ||
        transcript.length > 500
      )
        throw new Error();
      const pain = detectPain(transcript);
      let intent: CommandIntent = unsupported;
      if (pain === "urgent" || pain === "pain") {
        intent = { type: "pain_stop", urgent: pain === "urgent" };
      } else if (pain !== "negated") {
        await reserve("provider", config, signal);
        const extracted = parseIntent(
          await provider.interpret(transcript, input.clarification, signal),
        );
        intent =
          extracted.type === "pain_stop"
            ? { type: "ambiguous" }
            : forClarification(extracted, input.clarification);
      }
      signal.throwIfAborted();
      return Response.json(
        { requestId: input.requestId, transcript, intent },
        { headers },
      );
    }
    const audio = await provider.speak(input, signal);
    signal.throwIfAborted();
    headers.set("Content-Type", "audio/wav");
    return new Response(audio, { headers });
  } catch (error) {
    if (error instanceof Problem) return fail(error.status, error.code);
    console.error(endpoint, "unavailable");
    return fail(503, "unavailable");
  }
}
