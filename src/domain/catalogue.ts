import {
  durations,
  equipment,
  movements,
  type Exercise,
  type WorkoutTemplate,
} from "./types";

export const catalogue = {
  version: 1,
  review: null,
  exercises: [
    {
      id: "machine-chest-press",
      name: "Machine chest press",
      equipment: "Machines",
      equipmentLabel: "Chest press machine",
      movement: "push",
      loadBasis: "stack-kg",
      setup: "Set the seat so the handles line up near mid-chest.",
      instruction:
        "Press forward smoothly, then bring the handles back under control.",
      source:
        "https://www.acefitness.org/resources/everyone/exercise-library/188/seated-chest-press/",
      alternatives: ["dumbbell-floor-press"],
    },
    {
      id: "leg-press",
      name: "Leg press",
      equipment: "Machines",
      equipmentLabel: "Leg press machine",
      movement: "legs",
      loadBasis: "stack-kg",
      setup: "Sit against the back pad with both feet flat on the platform.",
      instruction:
        "Press the platform away, keeping your knees soft at the top. Return slowly.",
      source:
        "https://www.acefitness.org/resources/everyone/exercise-library/154/seated-leg-press/",
      alternatives: ["goblet-squat"],
    },
    {
      id: "seated-cable-row",
      name: "Seated cable row",
      equipment: "Machines",
      equipmentLabel: "Cable machine",
      movement: "pull",
      loadBasis: "stack-kg",
      setup:
        "Sit tall with your feet braced and hold the cable handle with both hands.",
      instruction:
        "Draw the handle towards your lower ribs with a steady torso. Let your arms extend slowly.",
      source: "https://www.puregym.com/exercises/back/rows/seated-cable-row/",
      alternatives: ["dumbbell-row"],
    },
    {
      id: "dumbbell-floor-press",
      name: "Dumbbell floor press",
      equipment: "Dumbbells",
      equipmentLabel: "Dumbbells",
      movement: "push",
      loadBasis: "each-dumbbell-kg",
      setup: "Lie on the floor with knees bent and a dumbbell in each hand.",
      instruction:
        "Press the dumbbells up, then lower them until your upper arms gently meet the floor.",
      source:
        "https://support.runna.com/en/articles/6413209-floor-dumbbell-bench-press-exercise-tutorial",
      alternatives: ["machine-chest-press"],
    },
    {
      id: "goblet-squat",
      name: "Goblet squat",
      equipment: "Dumbbells",
      equipmentLabel: "One dumbbell",
      movement: "legs",
      loadBasis: "total-kg",
      setup: "Hold one dumbbell close to your chest with both hands.",
      instruction:
        "Bend at the hips and knees, then stand again with both feet planted.",
      source:
        "https://www.acefitness.org/resources/everyone/exercise-library/362/goblet-squat/",
      alternatives: ["leg-press"],
    },
    {
      id: "dumbbell-row",
      name: "Bent-over dumbbell row",
      equipment: "Dumbbells",
      equipmentLabel: "Dumbbells",
      movement: "pull",
      loadBasis: "each-dumbbell-kg",
      setup:
        "Hold a dumbbell in each hand and hinge at the hips with soft knees.",
      instruction:
        "Draw your elbows back while keeping your torso still. Lower the dumbbells slowly.",
      source:
        "https://www.verywellfit.com/how-to-properly-perform-the-dumbbell-bent-over-row-3498295",
      alternatives: ["seated-cable-row"],
    },
  ] satisfies readonly Exercise[],
};

const slots = [
  ["machine-chest-press", "dumbbell-floor-press"],
  ["leg-press", "goblet-squat"],
  ["seated-cable-row", "dumbbell-row"],
];

export const templates: readonly WorkoutTemplate[] = [
  {
    version: 1,
    minutes: 20,
    warmupSeconds: 300,
    setupSeconds: 120,
    sets: 1,
    reps: 8,
    workSeconds: 40,
    restSeconds: 60,
    slots,
  },
  {
    version: 1,
    minutes: 30,
    warmupSeconds: 420,
    setupSeconds: 120,
    sets: 2,
    reps: 8,
    workSeconds: 40,
    restSeconds: 90,
    slots,
  },
  {
    version: 1,
    minutes: 45,
    warmupSeconds: 600,
    setupSeconds: 180,
    sets: 2,
    reps: 10,
    workSeconds: 45,
    restSeconds: 120,
    slots,
  },
];

export function estimateSeconds(template: WorkoutTemplate) {
  const { warmupSeconds, slots, setupSeconds, sets, workSeconds, restSeconds } =
    template;
  return (
    warmupSeconds +
    slots.length * (setupSeconds + sets * (workSeconds + restSeconds))
  );
}

export function validateCatalogue(
  exercises: readonly Exercise[],
  workoutTemplates: readonly WorkoutTemplate[],
) {
  const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  if (byId.size !== exercises.length) throw new Error("Duplicate exercise ID");

  for (const exercise of exercises) {
    const { id, name, movement, setup, instruction, source, alternatives } =
      exercise;
    if (
      !id.trim() ||
      !name.trim() ||
      !setup.trim() ||
      !instruction.trim() ||
      !exercise.equipmentLabel.trim() ||
      !equipment.includes(exercise.equipment) ||
      !movements.includes(movement)
    ) {
      throw new Error(`Invalid exercise: ${id}`);
    }
    const url = URL.parse(source);
    if (url?.protocol !== "https:" || url.username || url.password) {
      throw new Error(`Invalid source: ${id}`);
    }
    if (
      (exercise.loadBasis === "stack-kg" &&
        exercise.equipment !== "Machines") ||
      (exercise.loadBasis === "each-dumbbell-kg" &&
        exercise.equipment !== "Dumbbells")
    ) {
      throw new Error(`Invalid load basis: ${id}`);
    }
    if (
      new Set(alternatives).size !== alternatives.length ||
      alternatives.some(
        (alternative) =>
          alternative === id || byId.get(alternative)?.movement !== movement,
      )
    ) {
      throw new Error(`Invalid alternative: ${id}`);
    }
  }

  if (
    workoutTemplates.length !== durations.length ||
    durations.some(
      (minutes) =>
        !workoutTemplates.some((template) => template.minutes === minutes),
    )
  ) {
    throw new Error("Expected one template for each supported duration");
  }

  for (const template of workoutTemplates) {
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
    if (
      ![
        version,
        warmupSeconds,
        setupSeconds,
        sets,
        reps,
        workSeconds,
        restSeconds,
      ].every((number) => Number.isSafeInteger(number) && number > 0) ||
      estimateSeconds(template) > minutes * 60
    ) {
      throw new Error(`Invalid template timing: ${minutes}`);
    }
    if (
      sets > 2 ||
      reps < 8 ||
      reps > 12 ||
      restSeconds < 60 ||
      restSeconds > 120
    ) {
      throw new Error(`Invalid template target: ${minutes}`);
    }
    if (
      slots.length !== movements.length ||
      slots.some(
        (ids, index) =>
          !ids.length ||
          new Set(ids).size !== ids.length ||
          ids.some((id) => byId.get(id)?.movement !== movements[index]),
      )
    ) {
      throw new Error(`Invalid template slot: ${minutes}`);
    }
  }
}
