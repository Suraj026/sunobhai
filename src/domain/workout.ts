import { catalogue, estimateSeconds, templates } from "./catalogue";
import {
  equipment,
  weekdays,
  type Exercise,
  type Preferences,
  type WorkoutPlan,
} from "./types";

export type PlanErrorCode = keyof Preferences | "benchOnly" | "noEquipment";

type PlanResult =
  | { ok: true; plan: WorkoutPlan }
  | {
      ok: false;
      field: keyof Preferences;
      code: PlanErrorCode;
      message: string;
    };

export function generatePlan(preferences: Preferences): PlanResult {
  if (preferences.experience !== "Beginner") {
    return {
      ok: false,
      field: "experience",
      code: "experience",
      message:
        "Choose Beginner to preview the available demonstration routine.",
    };
  }

  const days = weekdays.filter((day) => preferences.days.includes(day));
  if (
    days.length !== preferences.days.length ||
    days.length < 1 ||
    days.length > 3 ||
    weekdays.some(
      (day, index) =>
        days.includes(day) &&
        days.includes(weekdays[(index + 1) % weekdays.length]),
    )
  ) {
    return {
      ok: false,
      field: "days",
      code: "days",
      message:
        "Choose one to three training days with a rest day between each.",
    };
  }

  const template = templates.find(
    ({ minutes }) => String(minutes) === preferences.duration,
  );
  if (!template) {
    return {
      ok: false,
      field: "duration",
      code: "duration",
      message: "Choose a 20-, 30- or 45-minute target.",
    };
  }

  const available = equipment.filter((item) =>
    preferences.equipment.includes(item),
  );
  if (available.length !== preferences.equipment.length) {
    return {
      ok: false,
      field: "equipment",
      code: "equipment",
      message: "Choose from the listed equipment options.",
    };
  }

  const exercises = [];
  for (const slot of template.slots) {
    const candidates = slot.map((id) =>
      catalogue.exercises.find((exercise) => exercise.id === id),
    );
    const exercise = candidates.find(
      (item) => item && available.includes(item.equipment),
    );
    if (!exercise) {
      const benchOnly = available.includes("Bench");
      return {
        ok: false,
        field: "equipment",
        code: benchOnly ? "benchOnly" : "noEquipment",
        message: benchOnly
          ? "A bench alone has no demonstration plan. Select Machines or Dumbbells if available."
          : "Select Machines or Dumbbells if available to preview a plan.",
      };
    }
    exercises.push(exercise);
  }

  return {
    ok: true,
    plan: {
      id: `demo-v${catalogue.version}-${template.minutes}m-v${template.version}-${days.join("-")}-${available.join("-")}`,
      schemaVersion: 1,
      catalogueVersion: catalogue.version,
      preferences: { ...preferences, days, equipment: available },
      ...structuredClone({ template, exercises }),
      estimatedSeconds: estimateSeconds(template),
    },
  };
}

type SessionStatus =
  "active" | "paused" | "completed" | "ended" | "pain-stopped";
type ExerciseInstance = {
  id: string;
  catalogueId: string;
  targetSets: number;
  targetReps: number;
  restSeconds: number;
  status: "planned" | "completed" | "skipped" | "replaced";
};

const difficulties = ["unspecified", "easy", "comfortable", "heavy"] as const;
export type SetValues = {
  reps: number;
  difficulty?: (typeof difficulties)[number];
  load?: { kg: number; basis: Exercise["loadBasis"] };
};

type LoggedSet = SetValues & {
  id: string;
  exerciseId: string;
  ordinal: number;
  loggedAt: string;
};

type Undo = { actionId: string } & (
  { setId: string } | { replacementId: string; original: ExerciseInstance }
);

export type WorkoutSession = {
  id: string;
  planId: string;
  startedAt: string;
  localDate: string;
  status: SessionStatus;
  revision: number;
  equipment: readonly string[];
  currentExerciseId: string | null;
  exercises: readonly ExerciseInstance[];
  sets: readonly LoggedSet[];
  latestUndo: Undo | null;
};

type OrdinaryIntent =
  | { type: "pause" | "resume" | "skip" | "advance" | "end" }
  | { type: "log_set"; values: SetValues; loggedAt: string }
  | { type: "equipment_unavailable"; catalogueId?: string };

export type Intent = OrdinaryIntent | { type: "pain_stop" };

export type Proposal = Readonly<{
  id: string;
  sessionId: string;
  revision: number;
  exerciseId: string | null;
  intent: OrdinaryIntent;
  change: ReturnType<typeof describeChange>;
}>;

type Rejection = {
  ok: false;
  session: WorkoutSession;
  reason:
    | "invalid-intent"
    | "invalid-transition"
    | "stale-proposal"
    | "invalid-set"
    | "set-not-found"
    | "no-alternative"
    | "undo-unavailable";
};
type Mutation = Rejection | { ok: true; session: WorkoutSession };

export function startSession(
  plan: WorkoutPlan,
  {
    id,
    startedAt,
    localDate,
  }: Pick<WorkoutSession, "id" | "startedAt" | "localDate">,
): WorkoutSession {
  const exercises = plan.exercises.map((exercise, index): ExerciseInstance => ({
    id: `${id}:exercise:${index}`,
    catalogueId: exercise.id,
    targetSets: plan.template.sets,
    targetReps: plan.template.reps,
    restSeconds: plan.template.restSeconds,
    status: "planned",
  }));
  return {
    id,
    planId: plan.id,
    startedAt,
    localDate,
    status: "active",
    revision: 0,
    equipment: [...plan.preferences.equipment],
    currentExerciseId: exercises[0].id,
    exercises,
    sets: [],
    latestUndo: null,
  };
}

function reject(
  session: WorkoutSession,
  reason: Rejection["reason"],
): Rejection {
  return { ok: false, session, reason };
}

function update(
  session: WorkoutSession,
  patch: Partial<WorkoutSession>,
): Mutation {
  return {
    ok: true,
    session: {
      ...session,
      latestUndo: null,
      ...patch,
      revision: session.revision + 1,
    },
  };
}

function isOpen(session: WorkoutSession) {
  return session.status === "active" || session.status === "paused";
}

function nextActionId(session: WorkoutSession) {
  return `${session.id}:action:${session.revision + 1}`;
}

function checkedValues(
  values: SetValues,
  catalogueId: string,
): SetValues | null {
  if (!values) return null;
  const { reps, difficulty = "unspecified", load } = values;
  if (
    !Number.isInteger(reps) ||
    reps < 1 ||
    reps > 100 ||
    !difficulties.includes(difficulty)
  ) {
    return null;
  }
  if (load === undefined) return { reps, difficulty };
  if (
    !load ||
    !Number.isFinite(load.kg) ||
    load.kg <= 0 ||
    load.basis !==
      catalogue.exercises.find(({ id }) => id === catalogueId)?.loadBasis
  ) {
    return null;
  }
  return { reps, difficulty, load: { kg: load.kg, basis: load.basis } };
}

function isTimestamp(value: string) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/.test(
      value,
    )
  ) {
    return false;
  }
  const day = value.slice(0, 10);
  return (
    new Date(day).getUTCDate() === Number(day.slice(-2)) &&
    Number.isFinite(Date.parse(value))
  );
}

function apply(session: WorkoutSession, intent: OrdinaryIntent): Mutation {
  if (!isOpen(session)) return reject(session, "invalid-transition");
  if (intent.type === "end") {
    return update(session, { status: "ended", currentExerciseId: null });
  }
  if (session.status === "paused") {
    return intent.type === "resume"
      ? update(session, { status: "active" })
      : reject(session, "invalid-transition");
  }
  if (intent.type === "pause") return update(session, { status: "paused" });

  const exercise = session.exercises.find(
    ({ id }) => id === session.currentExerciseId,
  );
  if (exercise?.status !== "planned")
    return reject(session, "invalid-transition");
  const logged = session.sets.filter(
    ({ exerciseId }) => exerciseId === exercise.id,
  ).length;
  const remaining = exercise.targetSets - logged;

  switch (intent.type) {
    case "advance":
    case "skip": {
      if (intent.type === "advance" ? remaining !== 0 : remaining <= 0) {
        return reject(session, "invalid-transition");
      }
      const status = intent.type === "advance" ? "completed" : "skipped";
      const exercises = session.exercises.map<ExerciseInstance>((item) =>
        item.id === exercise.id ? { ...item, status } : item,
      );
      const next = exercises.find((item) => item.status === "planned");
      return update(session, {
        exercises,
        currentExerciseId: next?.id ?? null,
        status: next
          ? "active"
          : session.sets.length > 0
            ? "completed"
            : "ended",
      });
    }
    case "log_set": {
      if (remaining <= 0) return reject(session, "invalid-transition");
      const values = checkedValues(intent.values, exercise.catalogueId);
      if (!values || !isTimestamp(intent.loggedAt)) {
        return reject(session, "invalid-set");
      }
      const actionId = nextActionId(session);
      const set = {
        ...values,
        id: `${actionId}:set`,
        exerciseId: exercise.id,
        ordinal: logged + 1,
        loggedAt: intent.loggedAt,
      };
      return update(session, {
        sets: [...session.sets, set],
        latestUndo: { actionId, setId: set.id },
      });
    }
    case "equipment_unavailable": {
      if (
        remaining <= 0 ||
        (intent.catalogueId !== undefined &&
          intent.catalogueId !== exercise.catalogueId)
      ) {
        return reject(session, "invalid-transition");
      }
      const current = catalogue.exercises.find(
        ({ id }) => id === exercise.catalogueId,
      );
      const alternative = catalogue.exercises.find(
        ({ id, equipment }) =>
          current?.alternatives.some((candidate) => candidate === id) &&
          session.equipment.includes(equipment) &&
          !session.exercises.some(
            (item) =>
              item.catalogueId === id &&
              (item.status === "planned" || item.status === "replaced"),
          ),
      );
      if (!alternative) return reject(session, "no-alternative");
      const actionId = nextActionId(session);
      const replacement = {
        ...exercise,
        id: `${actionId}:replacement`,
        catalogueId: alternative.id,
        targetSets: remaining,
      };
      return update(session, {
        currentExerciseId: replacement.id,
        exercises: session.exercises.flatMap((item) =>
          item.id === exercise.id
            ? [{ ...item, status: "replaced" }, replacement]
            : [item],
        ),
        latestUndo: {
          actionId,
          replacementId: replacement.id,
          original: exercise,
        },
      });
    }
    default:
      return reject(session, "invalid-transition");
  }
}

function describeChange(type: OrdinaryIntent["type"], next: WorkoutSession) {
  const { status, currentExerciseId, sets, exercises } = next;
  const set = type === "log_set" ? sets.at(-1) : undefined;
  const replacement =
    type === "equipment_unavailable"
      ? exercises.find(({ id }) => id === currentExerciseId)
      : undefined;
  return Object.freeze({
    type,
    status,
    currentExerciseId,
    set:
      set &&
      Object.freeze({
        ...set,
        load: set.load && Object.freeze({ ...set.load }),
      }),
    replacement: replacement && Object.freeze({ ...replacement }),
  });
}

export function proposeAction(
  session: WorkoutSession,
  input: Intent | readonly Intent[],
): Mutation | { ok: true; proposal: Proposal } {
  if (input === null || typeof input !== "object")
    return reject(session, "invalid-intent");
  const intents = "type" in input ? [input] : input;
  if (!Array.isArray(intents)) return reject(session, "invalid-intent");
  const [intent, ...others] = intents;
  if (
    intent?.type === "pain_stop" ||
    others.some((candidate) => candidate?.type === "pain_stop")
  ) {
    return stopForPain(session);
  }
  if (!intent || others.length > 0) return reject(session, "invalid-intent");
  const result = apply(session, intent);
  if (!result.ok) return result;
  return {
    ok: true,
    proposal: Object.freeze({
      id: nextActionId(session),
      sessionId: session.id,
      exerciseId: session.currentExerciseId,
      revision: session.revision,
      intent: structuredClone(intent),
      change: describeChange(intent.type, result.session),
    }),
  };
}

export function confirmAction(
  session: WorkoutSession,
  proposal: Proposal,
): Mutation {
  if (
    proposal.sessionId !== session.id ||
    proposal.exerciseId !== session.currentExerciseId ||
    proposal.revision !== session.revision ||
    proposal.id !== nextActionId(session)
  ) {
    return reject(session, "stale-proposal");
  }
  const result = apply(session, proposal.intent);
  if (!result.ok) return result;
  // Revalidating the intent alone could commit values different from the preview.
  const change = describeChange(proposal.intent.type, result.session);
  return JSON.stringify(change) === JSON.stringify(proposal.change)
    ? result
    : reject(session, "stale-proposal");
}

export function stopForPain(session: WorkoutSession): Mutation {
  return isOpen(session)
    ? update(session, { status: "pain-stopped", currentExerciseId: null })
    : reject(session, "invalid-transition");
}

export function undoAction(
  session: WorkoutSession,
  actionId: string,
): Mutation {
  const undo = session.latestUndo;
  if (session.status !== "active" || !undo || undo.actionId !== actionId) {
    return reject(session, "undo-unavailable");
  }
  if ("setId" in undo) {
    return update(session, {
      sets: session.sets.filter(({ id }) => id !== undo.setId),
    });
  }
  return update(session, {
    currentExerciseId: undo.original.id,
    exercises: session.exercises
      .filter(({ id }) => id !== undo.replacementId)
      .map((item) => (item.id === undo.original.id ? undo.original : item)),
  });
}

export function correctSet(
  session: WorkoutSession,
  setId: string,
  values: SetValues,
): Mutation {
  const set = session.sets.find(({ id }) => id === setId);
  if (!set) return reject(session, "set-not-found");
  const exercise = session.exercises.find(({ id }) => id === set.exerciseId);
  if (!exercise) return reject(session, "set-not-found");
  const corrected = checkedValues(values, exercise.catalogueId);
  if (!corrected) return reject(session, "invalid-set");
  return update(session, {
    sets: session.sets.map((item) =>
      item.id === setId ? { ...item, load: undefined, ...corrected } : item,
    ),
  });
}
