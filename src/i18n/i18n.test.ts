import { describe, expect, test } from "vitest";
import { locales } from "../../supabase/functions/_shared/input";
import { catalogue } from "../domain/catalogue";
import { dictionaries, exerciseText, translations } from "./index";
import { normalizeNumber, normalizeReps, resolveExerciseAlias } from "./input";

const placeholders = (value: string) =>
  [...value.matchAll(/{{\s*(\w+)\s*}}/g)].map((match) => match[1]).sort();

describe.each(locales)("%s dictionary", (locale) => {
  test("contains every nonempty message with matching placeholders", () => {
    const english = dictionaries["en-IN"];
    const dictionary = dictionaries[locale];
    expect(Object.keys(dictionary).sort()).toEqual(Object.keys(english).sort());
    for (const [key, value] of Object.entries(english)) {
      const message = dictionary[key as keyof typeof english];
      expect(message.trim(), key).not.toBe("");
      expect(placeholders(message), key).toEqual(placeholders(value));
    }
    for (const { id } of catalogue.exercises) {
      for (const field of ["name", "equipmentLabel", "setup", "instruction"]) {
        expect(translations[locale].exists(`exercise.${id}.${field}`)).toBe(
          true,
        );
      }
    }
  });
});

test.each([
  ["hi-IN", /\p{Script=Devanagari}/u],
  ["mr-IN", /\p{Script=Devanagari}/u],
  ["gu-IN", /\p{Script=Gujarati}/u],
  ["ta-IN", /\p{Script=Tamil}/u],
] as const)("%s safety text uses its native script", (locale, script) => {
  for (const key of [
    "painStop",
    "painOutcome",
    "painMessage",
    "adultsOnly",
  ] as const) {
    expect(translations[locale].t(key)).toMatch(script);
  }
});

test.each([
  ["en-IN", "9 reps", "12.5 kg", "20 minutes"],
  ["hi-IN", "9 दोहराव", "12.5 किग्रा", "20 मिनट"],
  ["gu-IN", "9 વાર", "12.5 કિગ્રા", "20 મિનિટ"],
  ["mr-IN", "9 आवर्तने", "12.5 किलो", "20 मिनिटे"],
  ["ta-IN", "9 முறை", "12.5 கிலோ", "20 நிமிடங்கள்"],
] as const)(
  "%s preserves numeric quantities and units",
  (locale, reps, weight, time) => {
    const { t } = translations[locale];
    expect(t("reps", { count: 9 })).toBe(reps);
    expect(t("weightKg", { kg: 12.5 })).toBe(weight);
    expect(t("minutes", { count: 20 })).toBe(time);
  },
);

test.each(["12.5", "१२.५", "૧૨.૫", "௧௨.௫"])(
  "normalizes %s without changing its value",
  (text) => {
    expect(normalizeNumber(text)).toBe(12.5);
    expect(normalizeReps(text)).toBeNull();
  },
);

test.each(["", "0", "१०१", "1e1", "1,2", "9 kg", "-9", "9.0"])(
  "rejects %j as a repetition count",
  (text) => expect(normalizeReps(text)).toBeNull(),
);

test.each(["9", "९", "૯", "௯"])("accepts %s as nine reps", (text) => {
  expect(normalizeReps(text)).toBe(9);
});

test.each([
  ["en-IN", "  SEATED   CABLE ROW  ", "seated-cable-row"],
  ["hi-IN", "लेग प्रेस मशीन", "leg-press"],
  ["gu-IN", "ગૉબ્લેટ સ્ક્વૉટ", "goblet-squat"],
  ["mr-IN", "वाकून डंबेल रो", "dumbbell-row"],
  ["ta-IN", "டம்பல் ஃப்ளோர் பிரஸ்", "dumbbell-floor-press"],
] as const)(
  "%s resolves exact aliases to stable catalogue IDs",
  (locale, alias, id) => {
    expect(resolveExerciseAlias(locale, alias)).toBe(id);
    expect(resolveExerciseAlias(locale, "row")).toBeUndefined();
  },
);

test("a general equipment name is not an exercise alias", () => {
  expect(resolveExerciseAlias("en-IN", "Cable machine")).toBeUndefined();
  expect(resolveExerciseAlias("gu-IN", "ડમ્બેલ")).toBeUndefined();
});

test("each catalogue exercise has an unambiguous spoken name in every locale", () => {
  for (const locale of locales) {
    for (const exercise of catalogue.exercises) {
      const name = exerciseText(translations[locale].t, exercise);
      expect(resolveExerciseAlias(locale, name)).toBe(exercise.id);
    }
  }
});
