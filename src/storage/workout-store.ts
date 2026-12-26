import { locales, type Locale } from "../../supabase/functions/_shared/input";
import type { WorkoutPlan } from "../domain/types";
import { stopForPain, type WorkoutSession } from "../domain/workout";

type SavedSession = WorkoutSession & { targetMinutes?: number };

export type WorkoutSnapshot = {
  schemaVersion: 1;
  storageRevision: number;
  locale: Locale;
  plan: WorkoutPlan | null;
  sessions: readonly SavedSession[];
  audioEnabled: boolean;
  micEnabled: boolean;
  sampleReps: number | null;
};

export const workoutChannel = "sunobhai-workout";
const storeName = "workout";
const snapshotKey = "snapshot";

export class WorkoutRevisionError extends Error {
  constructor() {
    super("Workout data changed in another tab.");
    this.name = "WorkoutRevisionError";
  }
}

export function hasOpenWorkout(snapshot: WorkoutSnapshot) {
  return snapshot.sessions.some(
    ({ status }) => status === "active" || status === "paused",
  );
}

export function emptyWorkout(): WorkoutSnapshot {
  return {
    schemaVersion: 1,
    storageRevision: 0,
    locale: "en-IN",
    plan: null,
    sessions: [],
    audioEnabled: false,
    micEnabled: false,
    sampleReps: 8,
  };
}

type Instance = WorkoutSession["exercises"][number];

function exerciseInstance({
  id,
  catalogueId,
  targetSets,
  targetReps,
  restSeconds,
  status,
}: Instance): Instance {
  return { id, catalogueId, targetSets, targetReps, restSeconds, status };
}

// Copy only workout fields at the storage boundary, including nested records.
function storedSession(session: SavedSession): SavedSession {
  const {
    id,
    planId,
    startedAt,
    localDate,
    status,
    revision,
    currentExerciseId,
    equipment,
    latestUndo,
    targetMinutes,
  } = session;
  if (
    !id ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !["active", "paused", "completed", "ended", "pain-stopped"].includes(status)
  ) {
    throw new Error("Invalid stored workout session.");
  }
  return {
    id,
    planId,
    startedAt,
    localDate,
    status,
    revision,
    currentExerciseId,
    targetMinutes,
    equipment: [...equipment],
    exercises: session.exercises.map(exerciseInstance),
    sets: session.sets.map(
      ({ id, exerciseId, ordinal, loggedAt, reps, difficulty, load }) => ({
        id,
        exerciseId,
        ordinal,
        loggedAt,
        reps,
        difficulty,
        load: load && { kg: load.kg, basis: load.basis },
      }),
    ),
    latestUndo:
      latestUndo &&
      ("setId" in latestUndo
        ? { actionId: latestUndo.actionId, setId: latestUndo.setId }
        : {
            actionId: latestUndo.actionId,
            replacementId: latestUndo.replacementId,
            original: exerciseInstance(latestUndo.original),
          }),
  };
}

function storedPlan(plan: WorkoutPlan): WorkoutPlan {
  const {
    id,
    schemaVersion,
    catalogueVersion,
    estimatedSeconds,
    preferences,
    template,
  } = plan;
  const { experience, duration, days, equipment } = preferences;
  const {
    version,
    minutes,
    warmupSeconds,
    setupSeconds,
    sets,
    reps,
    workSeconds,
    restSeconds,
    slots,
  } = template;
  return {
    id,
    schemaVersion,
    catalogueVersion,
    estimatedSeconds,
    preferences: {
      experience,
      duration,
      days: [...days],
      equipment: [...equipment],
    },
    template: {
      version,
      minutes,
      warmupSeconds,
      setupSeconds,
      sets,
      reps,
      workSeconds,
      restSeconds,
      slots: slots.map((slot) => [...slot]),
    },
    exercises: plan.exercises.map(
      ({
        id,
        name,
        equipment,
        equipmentLabel,
        movement,
        loadBasis,
        setup,
        instruction,
        source,
        alternatives,
      }) => ({
        id,
        name,
        equipment,
        equipmentLabel,
        movement,
        loadBasis,
        setup,
        instruction,
        source,
        alternatives: [...alternatives],
      }),
    ),
  };
}

function storedSnapshot(value: WorkoutSnapshot): WorkoutSnapshot {
  const {
    schemaVersion,
    storageRevision,
    locale,
    plan,
    sessions,
    audioEnabled,
    micEnabled,
    sampleReps,
  } = value;
  if (
    schemaVersion !== 1 ||
    !Number.isSafeInteger(storageRevision) ||
    storageRevision < 0 ||
    !locales.includes(locale) ||
    typeof audioEnabled !== "boolean" ||
    typeof micEnabled !== "boolean" ||
    (sampleReps !== null &&
      (!Number.isInteger(sampleReps) || sampleReps < 1 || sampleReps > 100))
  ) {
    throw new Error("Invalid stored workout snapshot.");
  }
  return {
    schemaVersion,
    storageRevision,
    locale,
    audioEnabled,
    micEnabled,
    sampleReps,
    plan: plan === null ? null : storedPlan(plan),
    sessions: sessions.map(storedSession),
  };
}

function openWorkout() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("sunobhai", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transact(
  change?: (current: WorkoutSnapshot) => WorkoutSnapshot,
) {
  const db = await openWorkout();
  try {
    return await new Promise<WorkoutSnapshot>((resolve, reject) => {
      const transaction = db.transaction(
        storeName,
        change ? "readwrite" : "readonly",
      );
      const store = transaction.objectStore(storeName);
      const request = store.get(snapshotKey);
      let result: WorkoutSnapshot;
      let changed = false;
      let error: unknown;
      request.onsuccess = () => {
        try {
          const current =
            request.result === undefined
              ? emptyWorkout()
              : storedSnapshot(request.result);
          const next = change ? change(current) : current;
          changed = next !== current;
          result = changed
            ? storedSnapshot({
                ...next,
                storageRevision: current.storageRevision + 1,
              })
            : current;
          if (changed) store.put(result, snapshotKey);
        } catch (cause) {
          error = cause;
          transaction.abort();
        }
      };
      transaction.onabort = () =>
        reject(
          error ??
            transaction.error ??
            new DOMException("Workout transaction aborted.", "AbortError"),
        );
      transaction.oncomplete = () => {
        if (changed) {
          try {
            const channel = new BroadcastChannel(workoutChannel);
            try {
              channel.postMessage(result.storageRevision);
            } finally {
              channel.close();
            }
          } catch {
            // Focus refresh still works when notifications are unavailable.
          }
        }
        resolve(result);
      };
    });
  } finally {
    db.close();
  }
}

function recoverWorkout(snapshot: WorkoutSnapshot): WorkoutSnapshot {
  return {
    ...snapshot,
    sessions: snapshot.sessions.map((session) =>
      session.status === "active"
        ? { ...session, status: "paused", latestUndo: null }
        : session,
    ),
  };
}

export async function loadWorkout(): Promise<WorkoutSnapshot> {
  return recoverWorkout(await transact());
}

export function saveWorkout(
  expectedRevision: number,
  snapshot: WorkoutSnapshot,
): Promise<WorkoutSnapshot> {
  return transact((current) => {
    if (current.storageRevision !== expectedRevision)
      throw new WorkoutRevisionError();
    return snapshot;
  });
}

export function clearWorkout(
  expectedRevision: number,
): Promise<WorkoutSnapshot> {
  return saveWorkout(expectedRevision, { ...emptyWorkout(), sampleReps: null });
}

export async function savePainStop(
  sessionId: string,
): Promise<WorkoutSnapshot> {
  const latest = await transact((current) => {
    const session = current.sessions.find(({ id }) => id === sessionId);
    if (!session) return current;
    const result = stopForPain(session);
    return result.ok
      ? {
          ...current,
          sessions: current.sessions.map((item) =>
            item === session ? result.session : item,
          ),
        }
      : current;
  });
  return recoverWorkout(latest);
}
