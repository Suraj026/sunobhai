import type { Exercise as CatalogueExercise } from "../domain/types";
import { generatePlan } from "../domain/workout";
import { normalizeReps } from "../i18n/input";

const defaultResult = generatePlan({
  experience: "Beginner",
  days: ["Mon", "Wed", "Fri"],
  duration: "30",
  equipment: ["Machines", "Dumbbells"],
});
if (!defaultResult.ok) throw new Error(defaultResult.message);
export const defaultPlan = defaultResult.plan;

export type Exercise = CatalogueExercise & { reps?: number | null };
export type SessionStatus =
  "ready" | "active" | "paused" | "ended" | "pain-stopped";

export function readReps(form: HTMLFormElement) {
  return normalizeReps(String(new FormData(form).get("reps") ?? ""));
}
