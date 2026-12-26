import {
  forClarification,
  parseIntent,
  type Clarification,
  type Locale,
} from "../../supabase/functions/_shared/input";

const base = "https://gdldbyedfyhnjmaxcypu.supabase.co/functions/v1/";
export class VoiceBudgetError extends Error {}
export class VoiceRequestError extends Error {
  constructor(readonly status: number) {
    super(`Voice request failed (${status}).`);
  }
}

let demoCode = "";
export function setDemoCode(code: string) {
  demoCode = code;
}

async function post(
  endpoint: "command" | "speak",
  body: FormData | string,
  signal: AbortSignal,
) {
  if (!demoCode) throw new Error("Enter the demo code.");
  const headers = new Headers({ "X-Demo-Code": demoCode });
  if (typeof body === "string") headers.set("Content-Type", "application/json");
  const res = await fetch(base + endpoint, {
    method: "POST",
    headers,
    body,
    // Give the 12-second server deadline room for upload and response transfer.
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    cache: "no-store",
    redirect: "error",
  });
  if (res.status === 402) throw new VoiceBudgetError("Voice budget exhausted.");
  if (!res.ok) throw new VoiceRequestError(res.status);
  return res;
}

export async function requestCommand(
  audio: Blob,
  locale: Locale,
  requestId: string,
  signal: AbortSignal,
  clarification: Clarification | null = null,
) {
  const data = new FormData();
  data.set("audio", audio, "clip.wav");
  data.set("locale", locale);
  data.set("requestId", requestId);
  if (clarification) data.set("clarification", JSON.stringify(clarification));
  const res = await post("command", data, signal);
  const result = await res.json();
  if (
    result?.requestId !== requestId ||
    typeof result.transcript !== "string" ||
    !result.transcript.trim() ||
    result.transcript.length > 500
  )
    throw new Error("Invalid voice response.");
  return {
    requestId,
    transcript: result.transcript as string,
    intent: forClarification(parseIntent(result.intent), clarification),
  };
}

export async function requestSpeech(
  locale: Locale,
  phraseId: "reps_heard" | "reps_logged",
  args: { reps: number },
  signal: AbortSignal,
) {
  const res = await post(
    "speak",
    JSON.stringify({ locale, phraseId, args }),
    signal,
  );
  const audio = await res.blob();
  if (audio.type !== "audio/wav" || !audio.size)
    throw new Error("Invalid speech response.");
  return audio;
}
