export const weekdays = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const;
export const equipment = ["Machines", "Dumbbells", "Bench"] as const;
export const durations = [20, 30, 45];
export const movements = ["push", "legs", "pull"] as const;

export type Preferences = {
  experience: string;
  days: readonly string[];
  duration: string;
  equipment: readonly string[];
};

export type Exercise = {
  id: string;
  name: string;
  equipment: (typeof equipment)[number];
  equipmentLabel: string;
  movement: (typeof movements)[number];
  loadBasis: "stack-kg" | "each-dumbbell-kg" | "total-kg";
  setup: string;
  instruction: string;
  source: string;
  alternatives: readonly string[];
};

export type WorkoutTemplate = {
  version: number;
  minutes: number;
  warmupSeconds: number;
  setupSeconds: number;
  sets: number;
  reps: number;
  workSeconds: number;
  restSeconds: number;
  slots: readonly (readonly string[])[];
};

export type WorkoutPlan = {
  id: string;
  schemaVersion: number;
  catalogueVersion: number;
  preferences: Preferences;
  template: WorkoutTemplate;
  exercises: readonly Exercise[];
  estimatedSeconds: number;
};
