import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearWorkout,
  emptyWorkout,
  hasOpenWorkout,
  loadWorkout,
  savePainStop,
  saveWorkout,
  workoutChannel,
  WorkoutRevisionError,
  type WorkoutSnapshot,
} from "./workout-store";

type Status = "loading" | "saved" | "saving" | "unsaved" | "conflict";
type State = { snapshot: WorkoutSnapshot; status: Status };
type Write = { snapshot: WorkoutSnapshot; clear: boolean; painId?: string };

export function useWorkout() {
  const [state, setState] = useState<State>(() => ({
    snapshot: emptyWorkout(),
    status: "loading",
  }));
  const current = useRef(state);
  const revision = useRef(0);
  const pending = useRef<Write | null>(null);
  const writing = useRef(false);
  const refreshId = useRef(0);
  const refreshAfterWrite = useRef(false);
  const publish = useCallback((next: State) => {
    current.current = next;
    setState(next);
  }, []);

  const refresh = useCallback(
    async (discardChanges = false) => {
      if (writing.current) {
        refreshAfterWrite.current = true;
        return;
      }
      if (pending.current && !discardChanges) return;
      const before = current.current;
      const id = ++refreshId.current;
      const isCurrent = () =>
        id === refreshId.current &&
        current.current === before &&
        !writing.current;
      try {
        const snapshot = await loadWorkout();
        if (!isCurrent()) return;
        if (
          before.status !== "saved" ||
          snapshot.storageRevision > revision.current
        ) {
          pending.current = null;
          revision.current = snapshot.storageRevision;
          publish({ snapshot, status: "saved" });
        }
      } catch {
        if (isCurrent()) {
          publish({
            ...before,
            status: before.status === "conflict" ? "conflict" : "unsaved",
          });
        }
      }
    },
    [publish],
  );

  useEffect(() => {
    const reload = () => void refresh();
    reload();
    window.addEventListener("focus", reload);
    window.addEventListener("pageshow", reload);
    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel(workoutChannel);
      channel.onmessage = reload;
    } catch {
      // Reloading on focus covers browsers without BroadcastChannel.
    }
    return () => {
      channel?.close();
      window.removeEventListener("focus", reload);
      window.removeEventListener("pageshow", reload);
    };
  }, [refresh]);

  async function flush() {
    if (writing.current) return;
    writing.current = true;
    try {
      while (pending.current) {
        const write = pending.current;
        publish({ snapshot: write.snapshot, status: "saving" });
        try {
          const saved = await (write.clear
            ? clearWorkout(revision.current)
            : saveWorkout(revision.current, write.snapshot));
          revision.current = saved.storageRevision;
          if (pending.current === write) {
            pending.current = null;
            publish({ snapshot: saved, status: "saved" });
          }
        } catch (error) {
          if (error instanceof WorkoutRevisionError) {
            const painId = pending.current?.painId;
            if (painId) {
              try {
                const saved = await savePainStop(painId);
                if (pending.current?.painId === painId) {
                  // Ordinary edits based on the old revision must stay rejected.
                  pending.current = null;
                  revision.current = saved.storageRevision;
                  publish({ snapshot: saved, status: "saved" });
                }
                continue;
              } catch {
                publish({ ...current.current, status: "unsaved" });
                return;
              }
            }
            publish({ ...current.current, status: "conflict" });
          } else {
            publish({ ...current.current, status: "unsaved" });
          }
          return;
        }
      }
    } finally {
      writing.current = false;
      if (refreshAfterWrite.current) {
        refreshAfterWrite.current = false;
        void refresh();
      }
    }
  }

  function update(
    change: (snapshot: WorkoutSnapshot) => WorkoutSnapshot,
    mode: "edit" | "pain" | "clear" = "edit",
  ) {
    const { status, snapshot } = current.current;
    if (status === "loading" || (status === "conflict" && mode !== "pain"))
      return;
    const next = change(snapshot);
    if (next === snapshot) return;
    pending.current = {
      snapshot: next,
      clear: mode === "clear",
      painId:
        mode === "pain"
          ? next.sessions.at(-1)?.id
          : mode === "clear"
            ? undefined
            : pending.current?.painId,
    };
    publish({ snapshot: next, status: "saving" });
    void flush();
  }

  function retry() {
    if (pending.current && current.current.status !== "conflict") void flush();
    else void refresh(true);
  }

  function canUpdate() {
    return (
      current.current.status === "saved" &&
      !hasOpenWorkout(current.current.snapshot)
    );
  }

  return { ...state, update, retry, canUpdate };
}
