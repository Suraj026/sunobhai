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

function hasExactKeys<Key extends string>(
  value: unknown,
  names: Key[],
): value is Record<Key, unknown> {
  return (
    !!value &&
    typeof value === "object" &&
    Object.keys(value).length === names.length &&
    names.every((name) => Object.hasOwn(value, name))
  );
}

export type Clarification =
  | { intent: "shorten"; missing: "minutes" }
  | { intent: "log_set"; missing: "reps" };

function parseClarification(
  value: FormDataEntryValue | null,
): Clarification | null {
  if (value === null) return null;
  if (typeof value === "string") {
    const pair = JSON.parse(value);
    if (hasExactKeys(pair, ["intent", "missing"])) {
      if (pair.intent === "shorten" && pair.missing === "minutes")
        return { intent: pair.intent, missing: pair.missing };
      if (pair.intent === "log_set" && pair.missing === "reps")
        return { intent: pair.intent, missing: pair.missing };
    }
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

const commandTypes = [
  "pain_stop",
  "equipment_unavailable",
  "shorten",
  "log_set",
  "load_feedback",
  "replay_note",
  "ambiguous",
  "unsupported",
];
const difficulties = ["easy", "comfortable", "heavy"] as const;
const loadBases = ["stack-kg", "each-dumbbell-kg", "total-kg"] as const;
type Difficulty = (typeof difficulties)[number];
type Load = { kg: number; basis: (typeof loadBases)[number] };

export type CommandIntent =
  | { type: "pain_stop"; urgent: boolean }
  | { type: "equipment_unavailable"; exercise_reference?: string }
  | { type: "shorten"; minutes: number | null }
  | {
      type: "log_set";
      reps: number | null;
      difficulty?: Difficulty;
      load?: Load;
    }
  | { type: "load_feedback"; difficulty: "easy" | "heavy" }
  | { type: "replay_note" | "ambiguous" }
  | { type: "unsupported"; reps: null };

export const unsupported = { type: "unsupported", reps: null } as const;

function isDifficulty(value: unknown): value is Difficulty {
  return difficulties.some((option) => option === value);
}

function isLoad(value: unknown): value is Load {
  return (
    hasExactKeys(value, ["kg", "basis"]) &&
    typeof value.kg === "number" &&
    Number.isFinite(value.kg) &&
    value.kg > 0 &&
    loadBases.some((basis) => basis === value.basis)
  );
}

export function parseIntent(value: unknown): CommandIntent {
  if (!value || typeof value !== "object" || !("type" in value))
    throw new Error();
  const type = value.type;
  switch (type) {
    case "pain_stop":
      if (
        hasExactKeys(value, ["type", "urgent"]) &&
        typeof value.urgent === "boolean"
      )
        return { type, urgent: value.urgent };
      break;
    case "equipment_unavailable":
      if (
        hasExactKeys(value, ["type", "exercise_reference"]) &&
        typeof value.exercise_reference === "string" &&
        value.exercise_reference.trim() &&
        value.exercise_reference.length <= 80
      )
        return { type, exercise_reference: value.exercise_reference };
      if (hasExactKeys(value, ["type"])) return { type };
      break;
    case "shorten":
      if (
        hasExactKeys(value, ["type", "minutes"]) &&
        (value.minutes === null ||
          (typeof value.minutes === "number" &&
            Number.isInteger(value.minutes) &&
            value.minutes >= 1 &&
            value.minutes <= 120))
      )
        return { type, minutes: value.minutes };
      break;
    case "log_set":
      if (
        "reps" in value &&
        (value.reps === null || isRepCount(value.reps)) &&
        Object.keys(value).every((key) =>
          ["type", "reps", "difficulty", "load"].includes(key),
        )
      ) {
        const { difficulty, load } = value as Record<string, unknown>;
        if (
          (!("difficulty" in value) || isDifficulty(difficulty)) &&
          (!("load" in value) || isLoad(load))
        )
          return {
            type,
            reps: value.reps,
            ...(isDifficulty(difficulty) ? { difficulty } : {}),
            ...(isLoad(load)
              ? { load: { kg: load.kg, basis: load.basis } }
              : {}),
          };
      }
      break;
    case "load_feedback":
      if (
        hasExactKeys(value, ["type", "difficulty"]) &&
        (value.difficulty === "easy" || value.difficulty === "heavy")
      )
        return { type, difficulty: value.difficulty };
      break;
    case "replay_note":
    case "ambiguous":
      if (hasExactKeys(value, ["type"])) return { type };
      break;
    case "unsupported":
      if (hasExactKeys(value, ["type", "reps"]) && value.reps === null)
        return unsupported;
      break;
  }
  throw new Error();
}

const modelProperties = {
  type: { type: "string", enum: commandTypes },
  urgent: { type: ["boolean", "null"] },
  exercise_reference: { type: ["string", "null"], minLength: 1, maxLength: 80 },
  minutes: { type: ["integer", "null"], minimum: 1, maximum: 120 },
  reps: { type: ["integer", "null"], minimum: 1, maximum: 100 },
  difficulty: { enum: [...difficulties, null] },
  load: {
    type: ["object", "null"],
    additionalProperties: false,
    required: ["kg", "basis"],
    properties: {
      kg: { type: "number", exclusiveMinimum: 0 },
      basis: { enum: loadBases },
    },
  },
};

export const commandSchema = {
  type: "object",
  additionalProperties: false,
  required: Object.keys(modelProperties),
  properties: modelProperties,
};

export function parseModelIntent(value: unknown) {
  if (!hasExactKeys(value, commandSchema.required)) throw new Error();
  const nullableRequired =
    value.type === "shorten"
      ? "minutes"
      : value.type === "log_set" || value.type === "unsupported"
        ? "reps"
        : "";
  return parseIntent(
    Object.fromEntries(
      Object.entries(value).filter(
        ([key, arg]) => arg !== null || key === nullableRequired,
      ),
    ),
  );
}

export function forClarification(
  intent: CommandIntent,
  pending: Clarification | null,
) {
  if (!pending || intent.type === "pain_stop" || intent.type === "ambiguous")
    return intent;
  if (
    intent.type === "shorten" &&
    pending.intent === "shorten" &&
    intent.minutes !== null
  )
    return intent;
  if (
    intent.type === "log_set" &&
    pending.intent === "log_set" &&
    intent.reps !== null
  )
    return intent;
  return unsupported;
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
