import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Action,
  CoachPortrait,
  RepsField,
  Sheet,
  Title,
} from "../components/ui";
import {
  weekdays,
  type Exercise as CatalogueExercise,
  type WorkoutPlan,
} from "../domain/types";
import { exerciseText } from "../i18n";
import { readReps, type Exercise, type SessionStatus } from "./demo";

function TrainingWeek({ days }: { days: readonly string[] }) {
  const { t } = useTranslation();
  return (
    <ul className="week" role="list" aria-label={t("trainingWeek")}>
      {weekdays.map((day) => {
        const trainingDay = days.includes(day);
        return (
          <li key={day} className={trainingDay ? "training-day" : ""}>
            <strong>{t(`day.${day}`)}</strong>
            <span>{trainingDay ? t("train") : t("rest")}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function Today({
  status,
  exercises,
  targetMinutes,
  trainingDays,
}: {
  status: SessionStatus;
  exercises: readonly Exercise[];
  targetMinutes: number;
  trainingDays: readonly string[];
}) {
  const { t } = useTranslation();
  const count = exercises.filter(
    (exercise) => typeof exercise.reps === "number",
  ).length;
  const locked = status === "ended" || status === "pain-stopped";
  return (
    <>
      <Title>{t("today")}</Title>
      <div className="today-grid">
        <section className="session-card">
          <p className="session-label">{t("sampleWorkout")}</p>
          <h2>{t("fullBody")}</h2>
          <ul className="session-facts">
            <li>{t("minuteTarget", { minutes: targetMinutes })}</li>
            <li>{t("exerciseCount", { count: exercises.length })}</li>
          </ul>
          {status !== "ready" && (
            <p>
              {t("setsProgress", { logged: count, total: exercises.length })}
            </p>
          )}
          <Action to={locked ? "/summary" : "/workout"}>
            {locked
              ? t("viewSummary")
              : status === "active" || status === "paused"
                ? t("resumeWorkout")
                : t("startWorkout")}
          </Action>
        </section>
        <figure className="coach-tile">
          <CoachPortrait />
          <figcaption>{t("coachName")}</figcaption>
        </figure>
      </div>
      <section className="next-up">
        <div className="section-heading">
          <h2>{t("trainingWeek")}</h2>
          <Action to="/plan" secondary>
            {t("viewWeek")}
          </Action>
        </div>
        <TrainingWeek days={trainingDays} />
      </section>
      <section className="next-up">
        <h2>{t("inThisWorkout")}</h2>
        <ol className="exercise-list workout-list" role="list">
          {exercises.map((exercise, index) => (
            <li key={exercise.id}>
              <strong>
                <span className="exercise-order" aria-hidden="true">
                  {index + 1}
                </span>
                {exerciseText(t, exercise)}
              </strong>
              <span>
                {exercise.movement === "legs" ? t("lowerBody") : t("upperBody")}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

export function Plan({ plan }: { plan: WorkoutPlan }) {
  const { t } = useTranslation();
  const { template, preferences, exercises, estimatedSeconds } = plan;
  return (
    <>
      <Title>{t("plan")}</Title>
      <p className="intro">{t("planIntro")}</p>
      <section className="card">
        <h2>{t("trainingWeek")}</h2>
        <TrainingWeek days={preferences.days} />
        <Action to="/onboarding" secondary>
          {t("editPreferences")}
        </Action>
      </section>
      <section className="card">
        <h2>{t("fullBody")}</h2>
        <p className="muted">
          {t("planTiming", {
            minutes: template.minutes,
            estimate: Math.ceil(estimatedSeconds / 60),
            warmup: template.warmupSeconds / 60,
          })}
        </p>
        {exercises.map((exercise) => (
          <details key={exercise.id}>
            <summary>{exerciseText(t, exercise)}</summary>
            <p>
              {exerciseText(t, exercise, "equipmentLabel")} ·{" "}
              {t("setTarget", {
                count: template.sets,
                reps: template.reps,
                seconds: template.restSeconds,
              })}
            </p>
            <p>
              {exerciseText(t, exercise, "setup")}{" "}
              {exerciseText(t, exercise, "instruction")}
            </p>
            <a
              className="button secondary"
              href={exercise.source}
              target="_blank"
              rel="noreferrer"
            >
              {t("exerciseSource")}
            </a>
          </details>
        ))}
      </section>
      <Action to="/today">{t("goToday")}</Action>
    </>
  );
}

function RestTimer({ until }: { until: number }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now);
  const remaining = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    if (!remaining) return;
    const interval = window.setTimeout(() => setNow(Date.now()), 1000);
    return () => window.clearTimeout(interval);
  }, [now, remaining]);

  return (
    <>
      <p className="rest-clock" aria-hidden="true">
        {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
      </p>
      <p className="muted" role="status">
        {remaining
          ? t("restRunning")
          : until
            ? t("restComplete")
            : t("restReady")}
      </p>
    </>
  );
}

function MicrophonePreview({
  enabled,
  onEnable,
}: {
  enabled: boolean;
  onEnable: () => void;
}) {
  const { t } = useTranslation();
  const [mic, setMic] = useState<"idle" | "recording" | "checking" | "error">(
    "idle",
  );
  useEffect(() => {
    if (mic !== "checking") return;
    const timeout = window.setTimeout(() => setMic("error"), 1100);
    return () => window.clearTimeout(timeout);
  }, [mic]);

  return (
    <>
      {!enabled && <p className="muted">{t("simulatedMic")}</p>}
      <div className="actions">
        <button
          type="button"
          className={mic === "recording" ? undefined : "secondary"}
          disabled={mic === "checking"}
          onClick={
            !enabled
              ? onEnable
              : () => setMic(mic === "recording" ? "checking" : "recording")
          }
        >
          {!enabled
            ? t("enableMic")
            : mic === "recording"
              ? t("stopRecording")
              : t("tryMic")}
        </button>
        {(mic === "recording" || mic === "checking") && (
          <button
            type="button"
            className="secondary"
            onClick={() => setMic("idle")}
          >
            {t("cancelMic")}
          </button>
        )}
      </div>
      <p role="status" className="status-line">
        {mic === "recording"
          ? t("demoRecording")
          : mic === "checking"
            ? t("checkingDemo")
            : ""}
      </p>
      {mic === "error" && (
        <p role="alert" className="feedback error">
          {t("demoUnsupported")}
        </p>
      )}
    </>
  );
}

export function Workout({
  exercises,
  until,
  offline,
  consent,
  onConsent,
  onSet,
  onEnd,
}: {
  exercises: readonly Exercise[];
  until: number;
  offline: boolean;
  consent: boolean;
  onConsent: () => void;
  onSet: (reps: number) => void;
  onEnd: () => void;
}) {
  const {
    t,
    i18n: { language: locale },
  } = useTranslation();
  const [sheet, setSheet] = useState<"log" | "end" | null>(null);
  const current = exercises.find((exercise) => exercise.reps === undefined);
  const logged = exercises.filter(
    (exercise) => typeof exercise.reps === "number",
  ).length;

  return (
    <>
      <Title>{t("workout")}</Title>
      <p className="intro">
        {t("fullBody")} <span aria-hidden="true">/</span> {t("demoLogging")}
      </p>
      <div className="workout-grid">
        <section className="card current-exercise">
          <p className="muted">
            {current
              ? t("exerciseProgress", {
                  current: exercises.indexOf(current) + 1,
                  total: exercises.length,
                })
              : t("allExercisesReviewed")}
          </p>
          <h2>{current ? exerciseText(t, current) : t("readyToFinish")}</h2>
          {current && <p>{exerciseText(t, current, "equipmentLabel")}</p>}
          <progress
            value={logged}
            max={exercises.length}
            aria-label={t("setsLogged")}
          />
          <p className="muted">
            {t("setsProgress", { logged, total: exercises.length })}
          </p>
          {current && (
            <div className="actions">
              <button type="button" onClick={() => setSheet("log")}>
                {t("logSet")}
              </button>
              <Action to="/adjustment" secondary>
                {t("adjustWorkout")}
              </Action>
              {!offline && (
                <Action to="/voice-test" secondary>
                  {t("voiceTest")}
                </Action>
              )}
            </div>
          )}
        </section>
        <section className="card rest-card" aria-label={t("restTimer")}>
          <h2>{t("restTimer")}</h2>
          <RestTimer key={until} until={until} />
        </section>
      </div>
      {sheet === "log" && current && (
        <Sheet title={t("logSetTitle")}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const reps = readReps(event.currentTarget);
              if (reps !== null) {
                onSet(reps);
                setSheet(null);
              }
            }}
          >
            <RepsField />
            <div className="actions">
              <button type="submit">{t("confirmSet")}</button>
              <button
                type="button"
                className="secondary"
                onClick={() => setSheet(null)}
              >
                {t("cancel")}
              </button>
            </div>
          </form>
        </Sheet>
      )}
      <section className="card coach-panel">
        <CoachPortrait />
        <div>
          <h2>{t("coach")}</h2>
          {offline ? (
            <p className="muted">{t("micOffline")}</p>
          ) : (
            <MicrophonePreview
              key={`${locale}:${current?.id}`}
              enabled={consent}
              onEnable={onConsent}
            />
          )}
        </div>
      </section>
      {sheet === "end" ? (
        <Sheet title={t("endQuestion")}>
          <p>{t("endIntro")}</p>
          <div className="actions">
            <button type="button" onClick={onEnd}>
              {t("confirmEnd")}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setSheet(null)}
            >
              {t("cancel")}
            </button>
          </div>
        </Sheet>
      ) : (
        <button
          type="button"
          className="secondary"
          onClick={() => setSheet("end")}
        >
          {t("endWorkout")}
        </button>
      )}
    </>
  );
}

export function Adjustment({
  current,
  alternative,
  onConfirm,
}: {
  current: Exercise | undefined;
  alternative: CatalogueExercise | undefined;
  onConfirm: (change: "swap" | "skip") => void;
}) {
  const { t } = useTranslation();
  const [skip, setSkip] = useState(false);
  const swap = skip ? undefined : alternative;
  return (
    <>
      <Title>{t("adjustment")}</Title>
      {!current ? (
        <div className="card">
          <p>{t("noRemaining")}</p>
          <Action to="/workout">{t("backWorkout")}</Action>
        </div>
      ) : (
        <Sheet title={t("reviewChange")}>
          {alternative && (
            <label className="check">
              <input
                type="checkbox"
                checked={skip}
                onChange={(event) => setSkip(event.target.checked)}
              />{" "}
              {t("skipInstead")}
            </label>
          )}
          <dl className="comparison">
            <div>
              <dt>{t("before")}</dt>
              <dd>{exerciseText(t, current)}</dd>
            </div>
            <div>
              <dt>{t("after")}</dt>
              <dd>{swap ? exerciseText(t, swap) : t("skipExercise")}</dd>
            </div>
          </dl>
          <p>{swap ? t("swapIntro") : t("skipIntro")}</p>
          <div className="actions">
            <button
              type="button"
              onClick={() => onConfirm(swap ? "swap" : "skip")}
            >
              {t("confirmChange")}
            </button>
            <Action to="/workout" secondary>
              {t("cancel")}
            </Action>
          </div>
        </Sheet>
      )}
    </>
  );
}

export function ClosedWorkout({
  pain,
  urgent = false,
}: {
  pain: boolean;
  urgent?: boolean;
}) {
  const { t } = useTranslation();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (pain) title.current?.focus();
  }, [pain]);
  return (
    <>
      <h1 ref={title} tabIndex={-1}>
        {pain ? t("sessionStopped") : t("workoutEnded")}
      </h1>
      <section
        className="card"
        aria-label={pain ? t("painOutcome") : t("workoutOutcome")}
      >
        {pain && (
          <p role="alert" className="feedback error">
            {t("painMessage")}
          </p>
        )}
        {pain && urgent && (
          <p role="alert" className="feedback error">
            {t("urgentPainHelp")}
          </p>
        )}
        <Action to="/summary">{t("viewSummary")}</Action>
      </section>
    </>
  );
}

export function Summary({
  exercises,
  status,
}: {
  exercises: readonly Exercise[];
  status: SessionStatus;
}) {
  const { t } = useTranslation();
  const logged = exercises.filter(
    (exercise) => typeof exercise.reps === "number",
  ).length;
  const closed = status === "ended" || status === "pain-stopped";
  const complete =
    logged > 0 && exercises.every((exercise) => exercise.reps !== undefined);
  const preview = [
    t("sampleReps", { reps: 8 }),
    t("sampleSkipped"),
    t("sampleIncomplete"),
  ];
  return (
    <>
      <Title>{t("summary")}</Title>
      <section className="card">
        <h2>
          {status === "pain-stopped"
            ? t("sessionStopped")
            : status === "ready"
              ? t("sampleSummary")
              : !closed
                ? t("workoutInProgress")
                : complete
                  ? t("workoutComplete")
                  : t("endedEarly")}
        </h2>
        <ul className="exercise-list">
          {exercises.map((exercise, i) => (
            <li key={exercise.id}>
              <strong>{exerciseText(t, exercise)}</strong>
              <span>
                {status === "ready"
                  ? preview[i]
                  : typeof exercise.reps === "number"
                    ? t("reps", { count: exercise.reps })
                    : exercise.reps === null
                      ? t("skipped")
                      : t("incomplete")}
              </span>
            </li>
          ))}
        </ul>
        <div className="actions">
          <Action to="/history">{t("viewHistory")}</Action>
          <Action to="/today" secondary>
            {t("backToday")}
          </Action>
        </div>
      </section>
    </>
  );
}

export function History({
  exercises,
  sampleReps,
  onCorrect,
}: {
  exercises: readonly Exercise[];
  sampleReps: number | null;
  onCorrect: (id: string, reps: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const [editing, setEditing] = useState<string | null>(null);
  const entries = [
    ...exercises.flatMap((exercise) =>
      typeof exercise.reps === "number"
        ? [
            {
              id: exercise.id,
              label: exerciseText(t, exercise),
              reps: exercise.reps,
            },
          ]
        : [],
    ),
    ...(sampleReps === null
      ? []
      : [{ id: "sample", label: t("sampleLegPress"), reps: sampleReps }]),
  ];
  return (
    <>
      <Title>{t("history")}</Title>
      <section className="card">
        <h2>{entries.length ? t("previousWorkouts") : t("noWorkouts")}</h2>
        {entries.length ? (
          <ul className="exercise-list history-list">
            {entries.map((entry) => (
              <li key={entry.id}>
                <div>
                  <strong>{entry.label}</strong>
                  <p>{t("reps", { count: entry.reps })}</p>
                </div>
                {editing === entry.id ? (
                  <Sheet title={t("correctReps")}>
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        const reps = readReps(event.currentTarget);
                        if (reps !== null) {
                          onCorrect(entry.id, reps);
                          setEditing(null);
                        }
                      }}
                    >
                      <RepsField defaultValue={entry.reps} />
                      <div className="actions">
                        <button type="submit">{t("saveCorrection")}</button>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => setEditing(null)}
                        >
                          {t("cancel")}
                        </button>
                      </div>
                    </form>
                  </Sheet>
                ) : (
                  <button
                    type="button"
                    className="secondary"
                    aria-label={t("correctExercise", {
                      exercise: entry.label.toLocaleLowerCase(i18n.language),
                    })}
                    onClick={() => setEditing(entry.id)}
                  >
                    {t("correctSet")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <>
            <p>{t("historyEmpty")}</p>
            <Action to="/today">{t("goToday")}</Action>
          </>
        )}
      </section>
    </>
  );
}
