import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Locale } from "../../supabase/functions/_shared/input";
import {
  Action,
  CoachPortrait,
  LanguageField,
  Sheet,
  Title,
} from "../components/ui";
import {
  durations,
  equipment,
  weekdays,
  type Preferences,
  type WorkoutPlan,
} from "../domain/types";
import { generatePlan, type PlanErrorCode } from "../domain/workout";

type LanguageProps = { locale: Locale; onLocale: (locale: Locale) => void };

export function Welcome({ locale, onLocale }: LanguageProps) {
  const { t } = useTranslation();
  return (
    <section className="welcome">
      <div className="welcome-copy">
        <Title>FitRaho</Title>
        <p className="welcome-tagline">{t("welcomeTagline")}</p>
        <p>{t("welcomeIntro")}</p>
        <LanguageField value={locale} onChange={onLocale} />
        <div className="actions">
          <Action to="/onboarding">{t("getStarted")}</Action>
          <Action to="/today" secondary>
            {t("exploreDemo")}
          </Action>
        </div>
      </div>
      <CoachPortrait className="welcome-art" />
    </section>
  );
}

export function Onboarding({
  preferences,
  onSave,
}: {
  preferences: Preferences;
  onSave: (plan: WorkoutPlan) => void;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState<PlanErrorCode | null>(null);
  return (
    <>
      <Title>{t("onboarding")}</Title>
      <p className="intro">{t("onboardingIntro")}</p>
      <form
        className="card setup-form"
        onChange={() => setError(null)}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const result = generatePlan({
            experience: String(data.get("experience")),
            days: data.getAll("day").map(String),
            duration: String(data.get("duration")),
            equipment: data.getAll("equipment").map(String),
          });
          if (result.ok) onSave(result.plan);
          else setError(result.code);
        }}
      >
        <div className="split-fields">
          <label className="field">
            {t("experience")}
            <select name="experience" defaultValue={preferences.experience}>
              <option value="Beginner">{t("experience.Beginner")}</option>
              <option value="Intermediate">
                {t("experience.Intermediate")}
              </option>
              <option value="Advanced">{t("experience.Advanced")}</option>
            </select>
          </label>
          <label className="field">
            {t("sessionDuration")}
            <select name="duration" defaultValue={preferences.duration}>
              {durations.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {t("minutes", { count: minutes })}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset>
          <legend>{t("trainingDays")}</legend>
          <div className="choices">
            {weekdays.map((day) => (
              <label key={day} className="choice">
                <input
                  type="checkbox"
                  name="day"
                  value={day}
                  defaultChecked={preferences.days.includes(day)}
                />
                {t(`day.${day}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>{t("availableEquipment")}</legend>
          <div className="choices">
            {equipment.map((item) => (
              <label key={item} className="choice">
                <input
                  type="checkbox"
                  name="equipment"
                  value={item}
                  defaultChecked={preferences.equipment.includes(item)}
                />
                {t(`equipment.${item}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="muted">{t("adultsOnly")}</p>
        {error && (
          <p className="feedback error" role="alert">
            {t(`planError.${error}`)}
          </p>
        )}
        <button type="submit">{t("previewPlan")}</button>
      </form>
    </>
  );
}

export function Settings({
  locale,
  onLocale,
  audio,
  consent,
  onAudio,
  onConsent,
  onClear,
  onInstall,
}: LanguageProps & {
  audio: boolean;
  consent: boolean;
  onAudio: (enabled: boolean) => void;
  onConsent: (enabled: boolean) => void;
  onClear: () => void;
  onInstall?: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Title>{t("settings")}</Title>
      <section className="card settings">
        <h2>{t("coachPreferences")}</h2>
        <LanguageField value={locale} onChange={onLocale} />
        <label className="check">
          <input
            type="checkbox"
            checked={audio}
            onChange={(event) => onAudio(event.target.checked)}
          />{" "}
          {t("coachAudio")}
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => onConsent(event.target.checked)}
          />{" "}
          {t("enableMic")}
        </label>
        <p className="muted">{t("simulatedCoach")}</p>
      </section>
      <section className="card settings">
        <h2>{t("demoData")}</h2>
        <p>{t("clearDataIntro")}</p>
        {confirm ? (
          <Sheet title={t("clearDataQuestion")}>
            <div className="actions">
              <button
                type="button"
                className="danger"
                onClick={() => {
                  onClear();
                  setConfirm(false);
                }}
              >
                {t("confirmClear")}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setConfirm(false)}
              >
                {t("cancel")}
              </button>
            </div>
          </Sheet>
        ) : (
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setConfirm(true);
            }}
          >
            {t("clearData")}
          </button>
        )}
      </section>
      <section className="card settings">
        <h2>{t("install")}</h2>
        {onInstall ? (
          <button type="button" onClick={() => void onInstall()}>
            {t("addHome")}
          </button>
        ) : (
          <details>
            <summary>{t("installInstructions")}</summary>
            <p>{t("installApple")}</p>
            <p>{t("installAndroid")}</p>
            <p>{t("installDesktop")}</p>
          </details>
        )}
      </section>
    </>
  );
}
