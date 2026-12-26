import type { Locale } from "../../supabase/functions/_shared/input";
import { catalogue } from "../domain/catalogue";
import { exerciseText, translations } from "./index";

function normalizeDigits(text: string) {
  // These Unicode digit blocks all start at a code point ending in hex 6.
  return text
    .trim()
    .replace(/[०-९૦-૯௦-௯]/g, (digit) => String((digit.charCodeAt(0) - 6) % 16));
}

export function normalizeNumber(text: string) {
  const digits = normalizeDigits(text);
  if (!/^\d+(?:\.\d+)?$/.test(digits)) return null;
  const value = Number(digits);
  return Number.isFinite(value) ? value : null;
}

export function normalizeReps(text: string) {
  const digits = normalizeDigits(text);
  if (!/^\d+$/.test(digits)) return null;
  const value = Number(digits);
  return value >= 1 && value <= 100 ? value : null;
}

function aliasKey(text: string) {
  return text.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

export function resolveExerciseAlias(locale: Locale, text: string) {
  const key = aliasKey(text);
  const { t } = translations[locale];
  const matches = catalogue.exercises.filter((exercise) => {
    const name = exerciseText(t, exercise);
    const aliases = [name, exercise.name];
    if (exercise.id === "leg-press" || exercise.id === "machine-chest-press")
      aliases.push(exerciseText(t, exercise, "equipmentLabel"));
    return aliases.some((alias) => aliasKey(alias) === key);
  });
  return matches.length === 1 ? matches[0].id : undefined;
}
