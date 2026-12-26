import { useState } from "react";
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
import { generatePlan } from "../domain/workout";

type LanguageProps = { locale: Locale; onLocale: (locale: Locale) => void };

export function Welcome({ locale, onLocale }: LanguageProps) {
  return (
    <section className="welcome">
      <div className="welcome-copy">
        <Title>FitRaho</Title>
        <p className="welcome-tagline">Find your gym rhythm.</p>
        <p>
          Plan your week, log your sets, and train one exercise at a time with
          SunoBhai.
        </p>
        <LanguageField value={locale} onChange={onLocale} />
        <div className="actions">
          <Action to="/onboarding">Get started</Action>
          <Action to="/today" secondary>
            Explore demo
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
  const [error, setError] = useState("");
  return (
    <>
      <Title>Onboarding</Title>
      <p className="intro">
        Tell us how you want to train. You’ll preview a sample routine before
        starting.
      </p>
      <form
        className="card setup-form"
        onChange={() => setError("")}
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
          else setError(result.message);
        }}
      >
        <div className="split-fields">
          <label className="field">
            Experience
            <select name="experience" defaultValue={preferences.experience}>
              <option>Beginner</option>
              <option>Intermediate</option>
              <option>Advanced</option>
            </select>
          </label>
          <label className="field">
            Session duration
            <select name="duration" defaultValue={preferences.duration}>
              {durations.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} minutes
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset>
          <legend>Training days</legend>
          <div className="choices">
            {weekdays.map((day) => (
              <label key={day} className="choice">
                <input
                  type="checkbox"
                  name="day"
                  value={day}
                  defaultChecked={preferences.days.includes(day)}
                />
                {day}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Available equipment</legend>
          <div className="choices">
            {equipment.map((item) => (
              <label key={item} className="choice">
                <input
                  type="checkbox"
                  name="equipment"
                  value={item}
                  defaultChecked={preferences.equipment.includes(item)}
                />
                {item}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="muted">
          This example is for adults 18+. Use it to explore the interface.
        </p>
        {error && (
          <p className="feedback error" role="alert">
            {error}
          </p>
        )}
        <button type="submit">Preview plan</button>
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
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Title>Settings</Title>
      <section className="card settings">
        <h2>Coach preferences</h2>
        <LanguageField value={locale} onChange={onLocale} />
        <p className="muted">The sample interface is in English.</p>
        <label className="check">
          <input
            type="checkbox"
            checked={audio}
            onChange={(event) => onAudio(event.target.checked)}
          />{" "}
          Coach audio preference
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => onConsent(event.target.checked)}
          />{" "}
          Enable microphone preview
        </label>
        <p className="muted">
          The workout preview uses simulated voice feedback and never opens your
          microphone.
        </p>
      </section>
      <section className="card settings">
        <h2>Demo data</h2>
        <p>Clear workout history and reset preferences in this browser.</p>
        {confirm ? (
          <Sheet title="Clear demo data?">
            <div className="actions">
              <button
                type="button"
                className="danger"
                onClick={() => {
                  onClear();
                  setConfirm(false);
                }}
              >
                Confirm clear
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setConfirm(false)}
              >
                Cancel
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
            Clear demo data
          </button>
        )}
      </section>
      <section className="card settings">
        <h2>Install FitRaho</h2>
        {onInstall ? (
          <button type="button" onClick={() => void onInstall()}>
            Add to Home Screen
          </button>
        ) : (
          <details>
            <summary>Installation instructions</summary>
            <p>
              On iPhone or iPad, open FitRaho in Safari and choose Share, then
              Add to Home Screen.
            </p>
            <p>
              On Android, open the Chrome menu and choose Add to Home Screen or
              Install app.
            </p>
            <p>
              On a computer, look for Install in the browser menu or Add to Dock
              in Safari’s File menu.
            </p>
          </details>
        )}
      </section>
    </>
  );
}
