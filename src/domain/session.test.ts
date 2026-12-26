import { expect, test } from "vitest";
import {
  confirmAction,
  correctSet,
  generatePlan,
  proposeAction,
  startSession,
  stopForPain,
  undoAction,
  type Intent,
  type SetValues,
  type WorkoutSession,
} from "./workout";

const startedAt = "2026-12-26T08:00:00.000Z";
const loggedAt = "2026-12-26T08:10:00.000Z";
const log = { type: "log_set", values: { reps: 8 }, loggedAt } as const;
const busy = { type: "equipment_unavailable" } as const;
const pain = { type: "pain_stop" } as const;

function start(duration = "30", equipment = ["Machines", "Dumbbells"]) {
  const result = generatePlan({
    experience: "Beginner",
    days: ["Mon"],
    duration,
    equipment,
  });
  if (!result.ok) throw new Error(result.message);
  return startSession(result.plan, {
    id: "workout-1",
    startedAt,
    localDate: "2026-12-26",
  });
}

function proposal(session: WorkoutSession, intent: Intent) {
  const result = proposeAction(session, intent);
  if (!result.ok || !("proposal" in result))
    throw new Error("Expected proposal");
  return result.proposal;
}

function commit(session: WorkoutSession, intent: Intent) {
  const result = confirmAction(session, proposal(session, intent));
  if (!result.ok) throw new Error(result.reason);
  expect(result.session.revision).toBe(session.revision + 1);
  return result.session;
}

function state(status: WorkoutSession["status"]) {
  const session = start("20");
  switch (status) {
    case "active":
      return session;
    case "paused":
      return commit(session, { type: "pause" });
    case "completed": {
      const logged = commit(session, log);
      const second = commit(logged, { type: "advance" });
      const third = commit(second, { type: "skip" });
      return commit(third, { type: "skip" });
    }
    case "ended":
      return commit(commit(session, log), { type: "end" });
    case "pain-stopped":
      return stopForPain(commit(session, log)).session;
  }
}

test("starting a generated plan creates an active session at the first exercise", () => {
  const session = start();
  expect(session).toMatchObject({
    id: "workout-1",
    startedAt,
    localDate: "2026-12-26",
    revision: 0,
    status: "active",
    sets: [],
    exercises: [
      {
        catalogueId: "machine-chest-press",
        targetSets: 2,
        targetReps: 8,
        restSeconds: 90,
        status: "planned",
      },
      { catalogueId: "leg-press", status: "planned" },
      { catalogueId: "seated-cable-row", status: "planned" },
    ],
  });
  expect(session.currentExerciseId).toBe(session.exercises[0].id);
  expect(new Set(session.exercises.map(({ id }) => id)).size).toBe(3);
});

const transitions = [
  ["active", { type: "pause" }, "paused"],
  ["active", { type: "resume" }, null],
  ["active", { type: "advance" }, null],
  ["active", { type: "skip" }, "active"],
  ["active", { type: "end" }, "ended"],
  ["active", log, "active"],
  ["active", busy, "active"],
  ["paused", { type: "pause" }, null],
  ["paused", { type: "resume" }, "active"],
  ["paused", { type: "advance" }, null],
  ["paused", { type: "skip" }, null],
  ["paused", { type: "end" }, "ended"],
  ["paused", log, null],
  ["paused", busy, null],
  ...(["completed", "ended", "pain-stopped"] as const).flatMap((status) =>
    (
      [
        { type: "pause" },
        { type: "resume" },
        { type: "advance" },
        { type: "skip" },
        { type: "end" },
        log,
        busy,
      ] as const
    ).map((intent) => [status, intent, null] as const),
  ),
] as const satisfies readonly (readonly [
  WorkoutSession["status"],
  Intent,
  WorkoutSession["status"] | null,
])[];

test.each(
  transitions.map(([status, intent, expected]) => ({
    status,
    intent,
    expected,
  })),
)("$status + $intent.type → $expected", ({ status, intent, expected }) => {
  const session = state(status);
  const before = structuredClone(session);
  if (expected) {
    expect(commit(session, intent).status).toBe(expected);
  } else {
    const result = proposeAction(session, intent);
    if (result.ok) throw new Error("Expected rejection");
    expect(result.session).toBe(session);
  }
  expect(session).toEqual(before);
});

test.each([
  ["active", true],
  ["paused", true],
  ["completed", false],
  ["ended", false],
  ["pain-stopped", false],
] as const)("pain stop from %s succeeds: %s", (status, allowed) => {
  const session = state(status);
  const before = structuredClone(session);
  const direct = stopForPain(session);
  expect(proposeAction(session, pain)).toEqual(direct);
  if (allowed) {
    expect(direct).toMatchObject({
      ok: true,
      session: {
        status: "pain-stopped",
        revision: session.revision + 1,
        currentExerciseId: null,
        latestUndo: null,
        sets: session.sets,
      },
    });
  } else {
    expect(direct.ok).toBe(false);
    expect(direct.session).toBe(session);
  }
  expect(session).toEqual(before);
});

test.each([log, busy])(
  "pain takes precedence over a simultaneous $type",
  (intent) => {
    const session = commit(start(), log);
    const pending = proposal(session, intent);
    const stopped = stopForPain(session).session;
    for (const intents of [
      [intent, pain],
      [pain, intent],
    ]) {
      expect(proposeAction(session, intents)).toEqual({
        ok: true,
        session: stopped,
      });
    }
    expect(stopped.sets).toEqual(session.sets);
    expect(stopped.exercises).toEqual(session.exercises);
    expect(confirmAction(stopped, pending)).toMatchObject({
      ok: false,
      session: stopped,
    });
    expect(undoAction(stopped, session.latestUndo!.actionId)).toMatchObject({
      ok: false,
      session: stopped,
    });
  },
);

test("a pain report applied to a newer active revision preserves its completed sets", () => {
  const earlier = start();
  const newer = commit(earlier, log);
  const result = proposeAction(newer, pain);
  expect(result).toMatchObject({
    ok: true,
    session: { status: "pain-stopped", sets: newer.sets, revision: 2 },
  });
});

test("a malformed neighboring command cannot mask a pain report", () => {
  const session = commit(start(), log);
  const detected = [log, null, pain] as unknown as Intent[];
  expect(proposeAction(session, detected)).toEqual(stopForPain(session));
});

test("proposing leaves the workout unchanged and double confirmation logs once", () => {
  const original = start();
  const pending = proposal(original, log);
  expect(original.sets).toEqual([]);
  expect(original.revision).toBe(0);
  const confirmed = confirmAction(original, pending).session;
  const duplicate = confirmAction(confirmed, pending);
  expect(confirmed.revision).toBe(1);
  expect(confirmed.sets).toMatchObject([
    {
      exerciseId: original.currentExerciseId,
      ordinal: 1,
      reps: 8,
      loggedAt,
      difficulty: "unspecified",
    },
  ]);
  expect(duplicate.ok).toBe(false);
  expect(duplicate.session).toBe(confirmed);
  const next = commit(confirmed, log);
  expect(next.sets.map(({ ordinal, reps }) => [ordinal, reps])).toEqual([
    [1, 8],
    [2, 8],
  ]);
  expect(next.sets[0].id).not.toBe(next.sets[1].id);
});

test("confirmation revalidates intent, session, exercise and revision", () => {
  const original = start("20");
  const pending = proposal(original, log);
  const logged = commit(original, log);
  const advanced = commit(logged, { type: "advance" });
  for (const [session, change] of [
    [original, { ...pending, sessionId: "other" }],
    [original, { ...pending, exerciseId: original.exercises[1].id }],
    [original, { ...pending, id: "other-action" }],
    [original, { ...pending, revision: -1 }],
    [original, { ...pending, intent: { ...log, values: { reps: 0 } } }],
    [advanced, pending],
  ] as const) {
    const before = structuredClone(session);
    const result = confirmAction(session, change);
    expect(result.ok).toBe(false);
    expect(result.session).toBe(session);
    expect(session).toEqual(before);
  }
});

test("advancing the final finished exercise completes the session", () => {
  let session = start("20");
  for (let ordinal = 0; ordinal < 3; ordinal++) {
    const logged = commit(session, log);
    expect(proposeAction(logged, log)).toMatchObject({
      ok: false,
      session: logged,
    });
    expect(proposeAction(logged, { type: "skip" })).toMatchObject({
      ok: false,
      session: logged,
    });
    expect(proposeAction(logged, busy)).toMatchObject({
      ok: false,
      session: logged,
    });
    session = commit(logged, { type: "advance" });
  }
  expect(session.status).toBe("completed");
  expect(session.currentExerciseId).toBeNull();
  expect(session.exercises.map(({ status }) => status)).toEqual([
    "completed",
    "completed",
    "completed",
  ]);
  expect(session.sets).toHaveLength(3);
});

test("an all-skipped session ends as partial", () => {
  let session = start();
  for (let ordinal = 0; ordinal < 3; ordinal++)
    session = commit(session, { type: "skip" });
  expect(session.status).toBe("ended");
  expect(session.exercises.map(({ status }) => status)).toEqual([
    "skipped",
    "skipped",
    "skipped",
  ]);
  expect(session.sets).toEqual([]);
  expect(session.currentExerciseId).toBeNull();
});

test("finishing with logged and explicitly skipped work completes the session", () => {
  const session = state("completed");
  expect(session.exercises.map(({ status }) => status)).toEqual([
    "completed",
    "skipped",
    "skipped",
  ]);
  expect(session.sets).toHaveLength(1);
});

test("substitution replaces only the remaining sets and preserves confirmed logs and load bases", () => {
  const logWithLoad = {
    ...log,
    values: { reps: 8, load: { kg: 12.5, basis: "stack-kg" } },
  } as const;
  const original = commit(start(), logWithLoad);
  const pending = proposal(original, busy);
  expect(pending.change.replacement).toMatchObject({
    catalogueId: "dumbbell-floor-press",
    targetSets: 1,
    restSeconds: 90,
  });
  const confirmed = confirmAction(original, pending);
  expect(confirmed.ok).toBe(true);
  const replaced = confirmed.session;
  const replacement = replaced.exercises[1];
  expect(replacement).toEqual(pending.change.replacement);
  expect(replaced.exercises[0]).toMatchObject({
    id: original.currentExerciseId,
    status: "replaced",
  });
  expect(replaced.currentExerciseId).toBe(replacement.id);
  expect(replacement).toMatchObject({
    catalogueId: "dumbbell-floor-press",
    targetSets: 1,
    targetReps: 8,
    restSeconds: 90,
    status: "planned",
  });
  expect(replaced.sets).toEqual(original.sets);
  expect(proposeAction(replaced, busy)).toMatchObject({
    ok: false,
    session: replaced,
  });
  const logged = commit(replaced, log);
  expect(logged.sets[1]).toMatchObject({
    exerciseId: replacement.id,
    ordinal: 1,
  });
  expect(logged.sets[1].load).toBeUndefined();
});

test("substitution rejects absent equipment and an explicit different exercise", () => {
  const machines = start("30", ["Machines"]);
  expect(proposeAction(machines, busy)).toMatchObject({
    ok: false,
    session: machines,
  });
  const both = start();
  expect(
    proposeAction(both, { ...busy, catalogueId: "leg-press" }),
  ).toMatchObject({ ok: false, session: both });
});

test("undo restores only the most recent compatible action", () => {
  const first = commit(start(), log);
  const replaced = commit(first, busy);
  expect(undoAction(replaced, first.latestUndo!.actionId).ok).toBe(false);
  const undone = undoAction(replaced, replaced.latestUndo!.actionId);
  expect(undone).toMatchObject({
    ok: true,
    session: {
      exercises: first.exercises,
      sets: first.sets,
      currentExerciseId: first.currentExerciseId,
      latestUndo: null,
      revision: 3,
    },
  });
  const logged = commit(undone.session, log);
  expect(undoAction(logged, logged.latestUndo!.actionId)).toMatchObject({
    ok: true,
    session: { sets: first.sets, latestUndo: null, revision: 5 },
  });
});

test("new logs and step transitions invalidate older undo", () => {
  const session = commit(start("20"), busy);
  const actionId = session.latestUndo!.actionId;
  const logged = commit(session, log);
  const advanced = commit(logged, { type: "advance" });
  expect(undoAction(logged, actionId)).toMatchObject({
    ok: false,
    session: logged,
  });
  expect(undoAction(advanced, logged.latestUndo!.actionId)).toMatchObject({
    ok: false,
    session: advanced,
  });
  expect(advanced.sets).toEqual(logged.sets);
});

test.each(["active", "paused", "completed", "ended", "pain-stopped"] as const)(
  "a specific confirmed set can be corrected in a %s session",
  (status) => {
    const session =
      status === "active" || status === "paused"
        ? status === "active"
          ? commit(start(), log)
          : commit(commit(start(), log), { type: "pause" })
        : state(status);
    const original = session.sets[0];
    const result = correctSet(session, original.id, {
      reps: 9,
      difficulty: "heavy",
    });
    expect(result).toMatchObject({
      ok: true,
      session: {
        status,
        revision: session.revision + 1,
        latestUndo: null,
        sets: [{ ...original, reps: 9, difficulty: "heavy" }],
      },
    });
    expect(original.reps).toBe(8);
  },
);

test("correction targets a stable set ID and invalidates an outstanding proposal", () => {
  const session = commit(commit(start(), log), log);
  const pending = proposal(session, { type: "advance" });
  const [first, second] = session.sets;
  const corrected = correctSet(session, first.id, { reps: 9 }).session;
  expect(corrected.sets).toEqual([{ ...first, reps: 9 }, second]);
  expect(confirmAction(corrected, pending)).toMatchObject({
    ok: false,
    session: corrected,
  });
  expect(undoAction(corrected, session.latestUndo!.actionId)).toMatchObject({
    ok: false,
    session: corrected,
  });
});

const invalidValues = [
  undefined as unknown as SetValues,
  { reps: 0 },
  { reps: -1 },
  { reps: 8.5 },
  { reps: 101 },
  { reps: NaN },
  { reps: "8" } as unknown as SetValues,
  { reps: 8, difficulty: "very heavy" } as unknown as SetValues,
  { reps: 8, load: { kg: 0, basis: "stack-kg" } },
  { reps: 8, load: { kg: -4, basis: "stack-kg" } },
  { reps: 8, load: { kg: Infinity, basis: "stack-kg" } },
  { reps: 8, load: { kg: 4, basis: "each-dumbbell-kg" } },
  { reps: 8, load: null } as unknown as SetValues,
] as const satisfies readonly SetValues[];

test.each(invalidValues)(
  "logging and correction reject invalid values %j",
  (values) => {
    const session = commit(start(), log);
    const before = structuredClone(session);
    expect(proposeAction(session, { ...log, values })).toMatchObject({
      ok: false,
      session,
    });
    const result = correctSet(session, session.sets[0].id, values);
    expect(result.ok).toBe(false);
    expect(result.session).toBe(session);
    expect(session).toEqual(before);
  },
);

test("empty or competing ordinary commands and unknown set IDs fail without mutation", () => {
  const session = start();
  for (const intents of [[], [log, busy]]) {
    expect(proposeAction(session, intents)).toMatchObject({
      ok: false,
      session,
    });
  }
  expect(proposeAction(session, { ...log, loggedAt: "" })).toMatchObject({
    ok: false,
    session,
  });
  const result = correctSet(session, "unknown", { reps: 8 });
  expect(result.ok).toBe(false);
  expect(result.session).toBe(session);
});

test.each([null, undefined, {}, "pause"])(
  "rejects invalid top-level intent %j without mutation",
  (input) => {
    const session = start();
    const result = proposeAction(session, input as Intent);
    if (result.ok) throw new Error("Expected rejection");
    expect(result.reason).toBe("invalid-intent");
    expect(result.session).toBe(session);
  },
);

test("a proposal owns its set values", () => {
  const session = start();
  const values: SetValues = { reps: 8, load: { kg: 12.5, basis: "stack-kg" } };
  const pending = proposal(session, { ...log, values });
  values.reps = 100;
  values.load!.kg = 20;
  const result = confirmAction(session, pending);
  expect(result).toMatchObject({
    ok: true,
    session: { sets: [{ reps: 8, load: { kg: 12.5, basis: "stack-kg" } }] },
  });
});

test("confirmation rejects an edit to the reps and load shown in a proposal", () => {
  const session = start();
  const pending = proposal(session, {
    ...log,
    values: { reps: 8, load: { kg: 12.5, basis: "stack-kg" } },
  });
  const edited = {
    ...pending,
    intent: {
      ...log,
      values: { reps: 9, load: { kg: 20, basis: "stack-kg" } },
    },
  } as const;
  const result = confirmAction(session, edited);
  expect(result).toMatchObject({ ok: false, reason: "stale-proposal" });
  expect(result.session).toBe(session);
  expect(pending.change.set).toMatchObject({
    reps: 8,
    ordinal: 1,
    load: { kg: 12.5 },
  });
  expect(confirmAction(session, pending).ok).toBe(true);
});

test.each(["1", "2026-12-26T08:10:00", "2026-02-30T08:10:00.000Z"])(
  "rejects an ambiguous or invalid set timestamp %s",
  (timestamp) => {
    const session = start();
    const result = proposeAction(session, { ...log, loggedAt: timestamp });
    expect(result).toMatchObject({ ok: false, reason: "invalid-set", session });
  },
);

test.each(["2026-12-26T13:40:00+05:30", "2026-12-26T08:10Z"])(
  "accepts an explicit timezone on a set timestamp %s",
  (timestamp) => {
    expect(
      commit(start(), { ...log, loggedAt: timestamp }).sets[0].loggedAt,
    ).toBe(timestamp);
  },
);

test("correcting a set can clear the recorded load without changing its identity", () => {
  const logged = commit(start(), {
    ...log,
    values: { reps: 1, load: { kg: 2.5, basis: "stack-kg" } },
  });
  const [original] = logged.sets;
  const result = correctSet(logged, original.id, { reps: 100 });
  expect(result).toMatchObject({
    ok: true,
    session: { sets: [{ ...original, reps: 100, load: undefined }] },
  });
});
