export function validateWav(bytes: Uint8Array) {
  const size = bytes.length - 44;
  if (size <= 0 || size > 320000 || size % 2 !== 0) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number) =>
    String.fromCharCode(...bytes.subarray(offset, offset + 4));
  return (
    tag(0) === "RIFF" &&
    view.getUint32(4, true) === size + 36 &&
    tag(8) === "WAVE" &&
    tag(12) === "fmt " &&
    view.getUint32(16, true) === 16 &&
    view.getUint16(20, true) === 1 &&
    view.getUint16(22, true) === 1 &&
    view.getUint32(24, true) === 16000 &&
    view.getUint32(28, true) === 32000 &&
    view.getUint16(32, true) === 2 &&
    view.getUint16(34, true) === 16 &&
    tag(36) === "data" &&
    view.getUint32(40, true) === size
  );
}

export const locales = ["en-IN", "hi-IN", "gu-IN", "mr-IN", "ta-IN"] as const;
export type Locale = (typeof locales)[number];
function isLocale(value: unknown): value is Locale {
  return locales.some((code) => code === value);
}

function hasExactKeys(
  value: unknown,
  names: string[],
): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === "object" &&
    Object.keys(value).length === names.length &&
    names.every((name) => Object.hasOwn(value, name))
  );
}

function parseClarification(value: FormDataEntryValue | null) {
  if (value === null) return null;
  if (typeof value === "string") {
    const pair = JSON.parse(value);
    if (
      hasExactKeys(pair, ["intent", "missing"]) &&
      ((pair.intent === "shorten" && pair.missing === "minutes") ||
        (pair.intent === "log_set" && pair.missing === "reps"))
    )
      return { intent: pair.intent, missing: pair.missing };
  }
  throw new Error();
}

export async function parseCommand(body: Response) {
  const data = await body.formData();
  const language = data.get("locale");
  const requestId = data.get("requestId");
  const file = data.get("audio");
  if (
    !isLocale(language) ||
    typeof requestId !== "string" ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(requestId) ||
    !(file instanceof File) ||
    file.type !== "audio/wav" ||
    [...data].length !== (data.has("clarification") ? 4 : 3)
  )
    throw new Error();
  const audio = new Uint8Array(await file.arrayBuffer());
  if (!validateWav(audio)) throw new Error();
  return {
    locale: language,
    requestId,
    audio,
    clarification: parseClarification(data.get("clarification")),
  };
}

const repsLogged = {
  "en-IN": "reps logged",
  "hi-IN": "रेप दर्ज हुए",
  "gu-IN": "રેપ નોંધાયા",
  "mr-IN": "रेप नोंदवले",
  "ta-IN": "முறைகள் பதிவாகின",
};

function isRepCount(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 100
  );
}

export function parseIntent(value: unknown) {
  if (hasExactKeys(value, ["type", "reps"])) {
    if (value.type === "log_set" && isRepCount(value.reps))
      return { type: value.type, reps: value.reps } as const;
    if (value.type === "unsupported" && value.reps === null)
      return { type: value.type, reps: null } as const;
  }
  throw new Error();
}

export function readback(locale: Locale, reps: number) {
  return {
    "en-IN": `I heard ${reps} ${reps === 1 ? "rep" : "reps"}.`,
    "hi-IN": `मैंने ${reps} रेप सुने।`,
    "gu-IN": `મેં ${reps} રેપ સાંભળ્યા.`,
    "mr-IN": `मी ${reps} रेप ऐकले.`,
    "ta-IN": `${reps} முறை என்று கேட்டேன்.`,
  }[locale];
}

export async function parseSpeech(body: Response) {
  const data: unknown = await body.json();
  if (
    !hasExactKeys(data, ["locale", "phraseId", "args"]) ||
    !isLocale(data.locale) ||
    (data.phraseId !== "reps_logged" && data.phraseId !== "reps_heard") ||
    !hasExactKeys(data.args, ["reps"])
  )
    throw new Error();
  const reps = data.args.reps;
  if (!isRepCount(reps)) throw new Error();
  const text =
    data.phraseId === "reps_heard"
      ? readback(data.locale, reps)
      : data.locale === "en-IN" && reps === 1
        ? "1 rep logged"
        : `${reps} ${repsLogged[data.locale]}`;
  if (text.length > 300) throw new Error();
  return { locale: data.locale, text };
}
