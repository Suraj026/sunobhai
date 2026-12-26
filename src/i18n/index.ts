import { createInstance, type TFunction } from "i18next";
import { locales, type Locale } from "../../supabase/functions/_shared/input";
import type { Exercise } from "../domain/types";
import en from "./locales/en-IN.json";
import gu from "./locales/gu-IN.json";
import hi from "./locales/hi-IN.json";
import mr from "./locales/mr-IN.json";
import ta from "./locales/ta-IN.json";

declare module "i18next" {
  interface CustomTypeOptions {
    keySeparator: false;
    resources: { translation: typeof en };
  }
}

export const dictionaries = {
  "en-IN": en,
  "hi-IN": hi,
  "gu-IN": gu,
  "mr-IN": mr,
  "ta-IN": ta,
} satisfies Record<Locale, Record<keyof typeof en, string>>;

export const translations = Object.fromEntries(
  locales.map((locale) => {
    const i18n = createInstance();
    void i18n.init({
      lng: locale,
      fallbackLng: false,
      load: "currentOnly",
      keySeparator: false,
      initAsync: false,
      interpolation: { escapeValue: false },
      resources: { [locale]: { translation: dictionaries[locale] } },
    });
    return [locale, i18n];
  }),
);

export function exerciseText(
  t: TFunction,
  exercise: Exercise,
  field: "name" | "equipmentLabel" | "setup" | "instruction" = "name",
) {
  return t(`exercise.${exercise.id}.${field}`, {
    defaultValue: exercise[field],
  });
}
