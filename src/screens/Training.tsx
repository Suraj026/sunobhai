import { useEffect, useRef, useState } from "react";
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
import { readReps, type Exercise, type SessionStatus } from "./demo";

function TrainingWeek({ days }: { days: readonly string[] }) {
  return (
    <ul className="week" role="list" aria-label="Training week">
      {weekdays.map((day) => {
        const trainingDay = days.includes(day);
        return (
          <li key={day} className={trainingDay ? "training-day" : ""}>
            <strong>{day}</strong>
            <span>{trainingDay ? "Train" : "Rest"}</span>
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
  const count = exercises.filter(
    (exercise) => typeof exercise.reps === "number",
  ).length;
  const locked = status === "ended" || status === "pain-stopped";
  return (
    <>
      <Title>Today</Title>
      <div className="today-grid">
        <section className="session-card">
          <p className="session-label">Sample workout</p>
          <h2>Full body strength</h2>
          <ul className="session-facts">
            <li>
              <strong>{targetMinutes} min</strong> target
            </li>
            <li>
              <strong>{exercises.length}</strong> exercises
            </li>
          </ul>
          {status !== "ready" && (
            <p>
              {count} of {exercises.length} sets logged
            </p>
          )}
          <Action to={locked ? "/summary" : "/workout"}>
            {locked
              ? "View summary"
              : status === "active"
                ? "Resume workout"
                : "Start workout"}
          </Action>
        </section>
        <figure className="coach-tile">
          <CoachPortrait />
          <figcaption>SunoBhai, your coach</figcaption>
        </figure>
      </div>
      <section className="next-up">
        <div className="section-heading">
          <h2>Training week</h2>
          <Action to="/plan" secondary>
            View weekly plan
          </Action>
        </div>
        <TrainingWeek days={trainingDays} />
      </section>
      <section className="next-up">
        <h2>In this workout</h2>
        <ol className="exercise-list workout-list" role="list">
          {exercises.map((exercise, index) => (
            <li key={exercise.id}>
              <strong>
                <span className="exercise-order" aria-hidden="true">
                  {index + 1}
                </span>
                {exercise.name}
              </strong>
              <span>
                {exercise.movement === "legs" ? "Lower body" : "Upper body"}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

export function Plan({ plan }: { plan: WorkoutPlan }) {
  const { template, preferences, exercises, estimatedSeconds } = plan;
  return (
    <>
      <Title>Plan</Title>
      <p className="intro">
        Demonstration routine for exploring the app. Awaiting professional
        review.
      </p>
      <section className="card">
        <h2>Training week</h2>
        <TrainingWeek days={preferences.days} />
        <Action to="/onboarding" secondary>
          Edit preferences
        </Action>
      </section>
      <section className="card">
        <h2>Full body strength</h2>
        <p className="muted">
          {template.minutes} min target · {Math.ceil(estimatedSeconds / 60)} min
          estimated, including {template.warmupSeconds / 60} min warm-up and
          rest
        </p>
        {exercises.map((exercise) => (
          <details key={exercise.id}>
            <summary>{exercise.name}</summary>
            <p>
              {exercise.equipmentLabel} · {template.sets}{" "}
              {template.sets === 1 ? "set" : "sets"} of {template.reps} reps ·{" "}
              {template.restSeconds}s rest
            </p>
            <p>
              {exercise.setup} {exercise.instruction}
            </p>
            <a
              className="button secondary"
              href={exercise.source}
              target="_blank"
              rel="noreferrer"
            >
              Exercise source (opens in new tab)
            </a>
          </details>
        ))}
      </section>
      <Action to="/today">Go to Today</Action>
    </>
  );
}

function RestTimer({ until }: { until: number }) {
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
          ? "Rest timer running"
          : until
            ? "Rest complete"
            : "Rest timer ready"}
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
      {!enabled && (
        <p className="muted">Simulated voice controls. No audio is recorded.</p>
      )}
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
            ? "Enable microphone preview"
            : mic === "recording"
              ? "Stop recording"
              : "Try microphone"}
        </button>
        {(mic === "recording" || mic === "checking") && (
          <button
            type="button"
            className="secondary"
            onClick={() => setMic("idle")}
          >
            Cancel microphone
          </button>
        )}
      </div>
      <p role="status" className="status-line">
        {mic === "recording"
          ? "Recording (demo)"
          : mic === "checking"
            ? "Checking demo recording…"
            : ""}
      </p>
      {mic === "error" && (
        <p role="alert" className="feedback error">
          The demo didn’t recognize a command. Log your set manually.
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
  const [sheet, setSheet] = useState<"log" | "end" | null>(null);
  const current = exercises.find((exercise) => exercise.reps === undefined);
  const logged = exercises.filter(
    (exercise) => typeof exercise.reps === "number",
  ).length;

  return (
    <>
      <Title>Workout</Title>
      <p className="intro">
        Full body strength <span aria-hidden="true">/</span> Demo logging, one
        sample set per exercise
      </p>
      <div className="workout-grid">
        <section className="card current-exercise">
          <p className="muted">
            {current
              ? `Exercise ${exercises.indexOf(current) + 1} of ${exercises.length}`
              : "All exercises reviewed"}
          </p>
          <h2>{current?.name ?? "Workout ready to finish"}</h2>
          {current && <p>{current.equipmentLabel}</p>}
          <progress
            value={logged}
            max={exercises.length}
            aria-label="Sets logged"
          />
          <p className="muted">
            {logged} of {exercises.length} sets logged
          </p>
          {current && (
            <div className="actions">
              <button type="button" onClick={() => setSheet("log")}>
                Log set
              </button>
              <Action to="/adjustment" secondary>
                Adjust workout
              </Action>
            </div>
          )}
        </section>
        <section className="card rest-card" aria-label="Rest timer">
          <h2>Rest timer</h2>
          <RestTimer key={until} until={until} />
        </section>
      </div>
      {sheet === "log" && current && (
        <Sheet title="Log a set">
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
              <button type="submit">Confirm set</button>
              <button
                type="button"
                className="secondary"
                onClick={() => setSheet(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        </Sheet>
      )}
      <section className="card coach-panel">
        <CoachPortrait />
        <div>
          <h2>Coach</h2>
          {offline ? (
            <p className="muted">Microphone preview is paused offline.</p>
          ) : (
            <MicrophonePreview
              key={current?.id}
              enabled={consent}
              onEnable={onConsent}
            />
          )}
        </div>
      </section>
      {sheet === "end" ? (
        <Sheet title="End this workout?">
          <p>
            See your logged sets and any remaining exercises in the summary.
          </p>
          <div className="actions">
            <button type="button" onClick={onEnd}>
              Confirm end
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setSheet(null)}
            >
              Cancel
            </button>
          </div>
        </Sheet>
      ) : (
        <button
          type="button"
          className="secondary"
          onClick={() => setSheet("end")}
        >
          End workout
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
  const [skip, setSkip] = useState(false);
  const swap = skip ? undefined : alternative;
  return (
    <>
      <Title>Adjustment</Title>
      {!current ? (
        <div className="card">
          <p>There are no remaining exercises to adjust.</p>
          <Action to="/workout">Back to workout</Action>
        </div>
      ) : (
        <Sheet title="Review a change">
          {alternative && (
            <label className="check">
              <input
                type="checkbox"
                checked={skip}
                onChange={(event) => setSkip(event.target.checked)}
              />{" "}
              Skip instead of swapping
            </label>
          )}
          <dl className="comparison">
            <div>
              <dt>Before</dt>
              <dd>{current.name}</dd>
            </div>
            <div>
              <dt>After</dt>
              <dd>{swap?.name ?? "Skip this exercise"}</dd>
            </div>
          </dl>
          <p>
            {swap
              ? "The machine is busy in this example. Preview a dumbbell alternative."
              : "This exercise will appear as skipped in your summary."}
          </p>
          <div className="actions">
            <button
              type="button"
              onClick={() => onConfirm(swap ? "swap" : "skip")}
            >
              Confirm change
            </button>
            <Action to="/workout" secondary>
              Cancel
            </Action>
          </div>
        </Sheet>
      )}
    </>
  );
}

export function ClosedWorkout({ pain }: { pain: boolean }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (pain) title.current?.focus();
  }, [pain]);
  return (
    <>
      <h1 ref={title} tabIndex={-1}>
        {pain ? "Session stopped" : "Workout ended"}
      </h1>
      <section
        className="card"
        aria-label={pain ? "Pain stop" : "Workout outcome"}
      >
        {pain && (
          <p role="alert" className="feedback error">
            You stopped this session because of pain. It cannot be resumed.
          </p>
        )}
        <Action to="/summary">View summary</Action>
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
  const logged = exercises.filter(
    (exercise) => typeof exercise.reps === "number",
  ).length;
  const closed = status === "ended" || status === "pain-stopped";
  const complete =
    logged > 0 && exercises.every((exercise) => exercise.reps !== undefined);
  const preview = [
    "8 reps (sample)",
    "Skipped (sample)",
    "Not completed (sample)",
  ];
  return (
    <>
      <Title>Summary</Title>
      <section className="card">
        <h2>
          {status === "pain-stopped"
            ? "Session stopped"
            : status === "ready"
              ? "Sample workout summary"
              : !closed
                ? "Workout in progress"
                : complete
                  ? "Workout complete"
                  : "Workout ended early"}
        </h2>
        <ul className="exercise-list">
          {exercises.map((exercise, i) => (
            <li key={exercise.name}>
              <strong>{exercise.name}</strong>
              <span>
                {status === "ready"
                  ? preview[i]
                  : typeof exercise.reps === "number"
                    ? `${exercise.reps} reps`
                    : exercise.reps === null
                      ? "Skipped"
                      : "Not completed"}
              </span>
            </li>
          ))}
        </ul>
        <div className="actions">
          <Action to="/history">View history</Action>
          <Action to="/today" secondary>
            Back to Today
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
  onCorrect: (name: string, reps: number) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const entries = [
    ...exercises.filter((exercise) => typeof exercise.reps === "number"),
    ...(sampleReps === null
      ? []
      : [{ name: "Sample leg press", reps: sampleReps }]),
  ];
  return (
    <>
      <Title>History</Title>
      <section className="card">
        <h2>{entries.length ? "Previous workouts" : "No workouts yet"}</h2>
        {entries.length ? (
          <ul className="exercise-list history-list">
            {entries.map((exercise) => (
              <li key={exercise.name}>
                <div>
                  <strong>{exercise.name}</strong>
                  <p>{exercise.reps} reps</p>
                </div>
                {editing === exercise.name ? (
                  <Sheet title="Correct logged reps">
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        const reps = readReps(event.currentTarget);
                        if (reps !== null) {
                          onCorrect(exercise.name, reps);
                          setEditing(null);
                          setNotice("Set corrected.");
                        }
                      }}
                    >
                      <RepsField defaultValue={exercise.reps ?? undefined} />
                      <div className="actions">
                        <button type="submit">Save correction</button>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => setEditing(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  </Sheet>
                ) : (
                  <button
                    type="button"
                    className="secondary"
                    aria-label={`Correct ${exercise.name.toLowerCase()}`}
                    onClick={() => {
                      setEditing(exercise.name);
                      setNotice("");
                    }}
                  >
                    Correct set
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <>
            <p>Your logged sets will appear here after you end a workout.</p>
            <Action to="/today">Go to Today</Action>
          </>
        )}
        <p role="status" className="status-line">
          {notice}
        </p>
      </section>
    </>
  );
}
