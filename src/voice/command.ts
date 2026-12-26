import {
  parseIntent,
  type Locale,
} from "../../supabase/functions/_shared/input";
import { detectPain } from "../../supabase/functions/_shared/pain";
import { catalogue, templates } from "../domain/catalogue";
import type { WorkoutTemplate } from "../domain/types";
import {
  proposeAction,
  type SetValues,
  type WorkoutSession,
} from "../domain/workout";
import { resolveExerciseAlias } from "../i18n/input";

function shorterSchedule(
  session: WorkoutSession,
  current: WorkoutTemplate,
  minutes: number,
) {
  if (minutes >= current.minutes) return { type: "noShorterPlan" } as const;
  const planned = session.exercises.filter(
    ({ status }) => status === "planned",
  );
  for (const template of [...templates].reverse()) {
    if (template.minutes >= current.minutes) continue;
    if (
      !planned.every(({ catalogueId }) =>
        template.slots.some((slot) => slot.includes(catalogueId)),
      )
    )
      continue;
    const exercises = planned.flatMap((exercise) => {
      const logged = session.sets.filter(
        ({ exerciseId }) => exerciseId === exercise.id,
      ).length;
      const sets = Math.min(template.sets, exercise.targetSets) - logged;
      return sets > 0
        ? [
            {
              catalogueId: exercise.catalogueId,
              sets,
              restSeconds: Math.max(exercise.restSeconds, template.restSeconds),
            },
          ]
        : [];
    });
    // Preserve the full warm-up until the first logged set and reserve current rest in full.
    const initial = session.sets.length
      ? Math.max(current.restSeconds, planned[0]?.restSeconds ?? 0)
      : Math.max(current.warmupSeconds, template.warmupSeconds);
    const seconds = exercises.reduce(
      (total, { sets, restSeconds }) =>
        total +
        Math.max(current.setupSeconds, template.setupSeconds) +
        sets *
          (Math.max(current.workSeconds, template.workSeconds) + restSeconds),
      initial,
    );
    if (exercises.length && seconds <= minutes * 60)
      return { type: "shorten", minutes, seconds, exercises } as const;
  }
  return { type: "noShorterPlan" } as const;
}

export function resolveCommand(
  response: { transcript: string; intent: unknown },
  locale: Locale,
  session: WorkoutSession,
  template: WorkoutTemplate,
  loggedAt: string,
  setDetails?: Omit<SetValues, "reps">,
) {
  const pain = detectPain(response.transcript);
  if (pain === "urgent" || pain === "pain")
    return { type: "pain_stop", urgent: pain === "urgent" } as const;
  let intent;
  try {
    intent = parseIntent(response.intent);
  } catch {
    return { type: "unsupported" } as const;
  }
  if (pain === "negated" || session.status !== "active")
    return { type: "unsupported" } as const;
  if (intent.type === "pain_stop" || intent.type === "ambiguous")
    return { type: "ambiguous" } as const;
  const current = session.exercises.find(
    ({ id }) => id === session.currentExerciseId,
  );
  if (intent.type === "shorten")
    return intent.minutes === null
      ? ({
          type: "clarification",
          clarification: { intent: "shorten", missing: "minutes" },
          setDetails: undefined,
        } as const)
      : shorterSchedule(session, template, intent.minutes);
  if (!current || intent.type === "unsupported")
    return { type: "unsupported" } as const;
  if (intent.type === "load_feedback") return intent;
  if (intent.type === "replay_note") {
    const exercise = catalogue.exercises.find(
      ({ id }) => id === current.catalogueId,
    );
    return exercise
      ? ({ type: "replay_note", exercise } as const)
      : ({ type: "unsupported" } as const);
  }
  if (intent.type === "log_set") {
    if (intent.reps === null)
      return {
        type: "clarification",
        clarification: { intent: "log_set", missing: "reps" },
        setDetails: { difficulty: intent.difficulty, load: intent.load },
      } as const;
    const details = setDetails ?? intent;
    const result = proposeAction(session, {
      type: intent.type,
      values: {
        reps: intent.reps,
        difficulty: details.difficulty,
        load: details.load,
      },
      loggedAt,
    });
    return result.ok && "proposal" in result
      ? ({ type: "proposal", proposal: result.proposal } as const)
      : ({ type: "unsupported" } as const);
  }
  if (intent.type === "equipment_unavailable") {
    if (
      intent.exercise_reference !== undefined &&
      resolveExerciseAlias(locale, intent.exercise_reference) !==
        current.catalogueId
    )
      return { type: "exerciseMismatch" } as const;
    const result = proposeAction(session, { type: intent.type });
    return result.ok && "proposal" in result
      ? ({ type: "proposal", proposal: result.proposal } as const)
      : ({ type: "noReplacement" } as const);
  }
  return { type: "unsupported" } as const;
}
