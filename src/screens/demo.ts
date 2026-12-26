import type { Exercise as CatalogueExercise } from "../domain/types";
import { generatePlan } from "../domain/workout";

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
  const value = Number(new FormData(form).get("reps"));
  return Number.isInteger(value) && value >= 1 && value <= 100 ? value : null;
}
