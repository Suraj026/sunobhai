// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useWorkout } from "./use-workout";
import * as store from "./workout-store";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function focus() {
  window.dispatchEvent(new Event("focus"));
}

test("overlapping refreshes publish the latest snapshot", async () => {
  const initial = store.emptyWorkout();
  const load = vi.spyOn(store, "loadWorkout").mockResolvedValue(initial);
  const { result } = renderHook(useWorkout);
  await waitFor(() => expect(result.current.status).toBe("saved"));

  load
    .mockResolvedValueOnce({ ...initial, storageRevision: 1 })
    .mockResolvedValueOnce({ ...initial, storageRevision: 2 });
  await act(async () => {
    focus();
    focus();
  });

  expect(result.current.snapshot.storageRevision).toBe(2);
});

test("a refresh requested during a write runs after it commits", async () => {
  const initial = store.emptyWorkout();
  const saved = { ...initial, audioEnabled: true, storageRevision: 1 };
  const latest = { ...saved, micEnabled: true, storageRevision: 2 };
  const load = vi.spyOn(store, "loadWorkout").mockResolvedValue(initial);
  vi.spyOn(store, "saveWorkout").mockImplementation(async () => {
    load.mockResolvedValue(latest);
    focus();
    return saved;
  });
  const { result } = renderHook(useWorkout);
  await waitFor(() => expect(result.current.status).toBe("saved"));

  await act(async () => {
    result.current.update(() => saved);
  });

  expect(result.current.snapshot).toEqual(latest);
});
