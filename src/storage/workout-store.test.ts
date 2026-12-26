import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { confirmAction, proposeAction, startSession } from "../domain/workout";
import { defaultPlan } from "../screens/demo";
import {
  clearWorkout,
  loadWorkout,
  savePainStop,
  saveWorkout,
  WorkoutRevisionError,
} from "./workout-store";

const startedAt = "2026-12-26T10:00:00.000Z";
const active = startSession(defaultPlan, {
  id: "session",
  startedAt,
  localDate: "2026-12-26",
});
const logProposal = proposeAction(active, {
  type: "log_set",
  values: { reps: 9, difficulty: "easy" },
  loggedAt: startedAt,
});
if (!logProposal.ok || !("proposal" in logProposal))
  throw Error("Invalid fixture");
const logged = confirmAction(active, logProposal.proposal).session;

beforeEach(() => vi.stubGlobal("indexedDB", new IDBFactory()));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function saveLogged() {
  return saveWorkout(0, { ...(await loadWorkout()), sessions: [logged] });
}

test("restore_confirmed_sets after closing and reopening the current database", async () => {
  await saveLogged();
  const snapshot = await loadWorkout();
  expect(snapshot.schemaVersion).toBe(1);
  expect(snapshot.storageRevision).toBe(1);
  expect(snapshot.sessions[0]).toMatchObject({
    revision: 1,
    status: "paused",
    sets: [{ reps: 9, difficulty: "easy", loggedAt: startedAt }],
    latestUndo: null,
  });
});

test("transaction_abort_preserves_history even after put succeeds", async () => {
  const saved = await saveLogged();
  const put = IDBObjectStore.prototype.put;
  const intercepted = vi
    .spyOn(IDBObjectStore.prototype, "put")
    .mockImplementation(function (this: IDBObjectStore, value, key) {
      const request = put.call(this, value, key);
      request.addEventListener("success", () => this.transaction.abort());
      return request;
    });
  await expect(
    saveWorkout(1, { ...saved, locale: "hi-IN" }),
  ).rejects.toMatchObject({
    name: "AbortError",
  });
  intercepted.mockRestore();
  expect(await loadWorkout()).toMatchObject({
    storageRevision: 1,
    locale: "en-IN",
    sessions: [{ sets: [{ reps: 9 }] }],
  });
});

test("stale_tab_write_rejected by the same transaction that commits", async () => {
  const initial = await loadWorkout();
  const [first, second] = await Promise.allSettled([
    saveWorkout(0, { ...initial, locale: "hi-IN" }),
    saveWorkout(0, { ...initial, locale: "ta-IN" }),
  ]);
  expect([first.status, second.status].sort()).toEqual([
    "fulfilled",
    "rejected",
  ]);
  const loser = first.status === "rejected" ? first : second;
  expect(loser).toMatchObject({ reason: expect.any(WorkoutRevisionError) });
  expect((await loadWorkout()).storageRevision).toBe(1);
});

test("clear_invalidates_old_revision and leaves a versioned empty snapshot", async () => {
  const saved = await saveLogged();
  expect(await clearWorkout(1)).toMatchObject({
    storageRevision: 2,
    plan: null,
    sessions: [],
  });
  await expect(saveWorkout(1, saved)).rejects.toBeInstanceOf(
    WorkoutRevisionError,
  );
  expect((await loadWorkout()).sessions).toEqual([]);
});

test("pain_stop_survives_reload and keeps sets written by a newer tab", async () => {
  await saveWorkout(0, { ...(await loadWorkout()), sessions: [active] });
  const newer = await loadWorkout();
  await saveWorkout(1, { ...newer, locale: "gu-IN", sessions: [logged] });
  expect(await savePainStop(active.id)).toMatchObject({ storageRevision: 3 });
  const recovered = await loadWorkout();
  expect(recovered).toMatchObject({
    locale: "gu-IN",
    sessions: [
      {
        status: "pain-stopped",
        revision: 2,
        sets: [{ reps: 9 }],
        latestUndo: null,
      },
    ],
  });
  expect(
    proposeAction(recovered.sessions[0], { type: "resume" }),
  ).toMatchObject({ ok: false });
  await clearWorkout(3);
  expect(await savePainStop(active.id)).toMatchObject({
    storageRevision: 4,
    sessions: [],
  });
});

test("publishes the committed revision to other tabs", async () => {
  const receiver = new BroadcastChannel("sunobhai-workout");
  try {
    const notice = new Promise<number>((resolve) => {
      receiver.onmessage = ({ data }) => resolve(data);
    });
    await saveLogged();
    expect(await notice).toBe(1);
  } finally {
    receiver.close();
  }
});

test("stored records exclude extra fields even inside domain records", async () => {
  const snapshot = await loadWorkout();
  const privateFields = {
    audio: new Blob(["private recording"]),
    transcript: "private transcript",
    providerCredentials: "private credential",
    proposal: { intent: "pending" },
  };
  const session = {
    ...logged,
    ...privateFields,
    sets: logged.sets.map((set) => ({ ...set, ...privateFields })),
  };
  await saveWorkout(0, { ...snapshot, ...privateFields, sessions: [session] });
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("sunobhai", 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    const stored = await new Promise((resolve, reject) => {
      const request = db.transaction("workout").objectStore("workout").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const serialized = JSON.stringify(stored);
    for (const field of Object.keys(privateFields)) {
      expect(serialized).not.toContain(JSON.stringify(field));
    }
    expect(stored).toMatchObject([
      { sessions: [{ latestUndo: logged.latestUndo }] },
    ]);
  } finally {
    db.close();
  }
});
