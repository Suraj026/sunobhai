export const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const equipment = ["Machines", "Dumbbells", "Bench"];

export const defaultPreferences = {
  experience: "Beginner",
  days: ["Mon", "Wed", "Fri"],
  duration: "30",
  equipment: ["Machines", "Dumbbells"],
};

export const samplePlan = [
  {
    name: "Machine chest press",
    equipment: "Chest press machine",
    focus: "Upper body",
  },
  { name: "Leg press", equipment: "Leg press machine", focus: "Lower body" },
  { name: "Seated cable row", equipment: "Cable machine", focus: "Upper body" },
];

export const sampleSwap = {
  name: "Dumbbell floor press",
  equipment: "Dumbbells",
  focus: "Upper body",
};

export type Preferences = typeof defaultPreferences;
export type Exercise = (typeof samplePlan)[number] & { reps?: number | null };
export type SessionStatus = "ready" | "active" | "ended" | "pain-stopped";

export function readReps(form: HTMLFormElement) {
  const value = Number(new FormData(form).get("reps"));
  return Number.isInteger(value) && value >= 1 && value <= 100 ? value : null;
}
