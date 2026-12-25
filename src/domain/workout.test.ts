import { expect, test } from "vitest";
import { catalogue, templates, validateCatalogue } from "./catalogue";
import { generatePlan } from "./workout";

const preferences = {
  experience: "Beginner",
  days: ["Mon", "Wed", "Fri"],
  duration: "30",
  equipment: ["Machines", "Dumbbells"],
};

test("every combination of onboarding options yields an eligible plan or an editable explanation", () => {
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const equipmentOptions = ["Machines", "Dumbbells", "Bench"];
  let accepted = 0;
  let explained = 0;
  for (const experience of ["Beginner", "Intermediate", "Advanced"]) {
    for (const duration of ["20", "30", "45"]) {
      for (let dayMask = 0; dayMask < 128; dayMask++) {
        const days = weekdays.filter((_, index) => dayMask & (1 << index));
        const consecutive = dayMask & ((dayMask << 1) | (dayMask >> 6));
        for (let equipmentMask = 0; equipmentMask < 8; equipmentMask++) {
          const equipment = equipmentOptions.filter(
            (_, index) => equipmentMask & (1 << index),
          );
          const result = generatePlan({
            experience,
            duration,
            days,
            equipment,
          });
          if (
            experience !== "Beginner" ||
            !days.length ||
            days.length > 3 ||
            consecutive ||
            !(equipmentMask & 3)
          ) {
            if (result.ok) throw new Error("Generated an ineligible plan");
            if (!result.message || !result.field)
              throw new Error("Missing editable explanation");
            explained++;
            continue;
          }
          if (!result.ok) throw new Error(result.message);
          expect(result.plan.preferences.days).toEqual(days);
          expect(result.plan.template.minutes).toBe(Number(duration));
          expect(result.plan.estimatedSeconds).toBeLessThanOrEqual(
            Number(duration) * 60,
          );
          expect(result.plan.exercises.map(({ movement }) => movement)).toEqual(
            ["push", "legs", "pull"],
          );
          expect(
            result.plan.exercises.every((exercise) =>
              equipment.includes(exercise.equipment),
            ),
          ).toBe(true);
          accepted++;
        }
      }
    }
  }
  expect({ accepted, explained }).toEqual({ accepted: 504, explained: 8712 });
});

test.each([
  ["20", 960],
  ["30", 1560],
  ["45", 2130],
])(
  "the %s-minute template estimates warm-up, setup, work and rest",
  (duration, seconds) => {
    const result = generatePlan({ ...preferences, duration });
    if (!result.ok) throw new Error(result.message);
    expect(result.plan.estimatedSeconds).toBe(seconds);
  },
);

test("equivalent preferences produce the same versioned plan and stable exercise IDs", () => {
  const result = generatePlan(preferences);
  if (!result.ok) throw new Error(result.message);
  expect(result.plan.exercises.map(({ id }) => id)).toEqual([
    "machine-chest-press",
    "leg-press",
    "seated-cable-row",
  ]);
  expect(result.plan.catalogueVersion).toBe(catalogue.version);
  expect(result.plan.template.version).toBe(1);
  expect(generatePlan(preferences)).toEqual(result);
  expect(
    generatePlan({
      ...preferences,
      days: ["Fri", "Mon", "Wed"],
      equipment: ["Dumbbells", "Machines"],
    }),
  ).toEqual(result);
});

test("editing a generated plan leaves future plans unchanged", () => {
  const result = generatePlan(preferences);
  if (!result.ok) throw new Error(result.message);
  const {
    template,
    exercises: [exercise],
  } = result.plan;
  const { reps } = template;
  const { name } = exercise;
  try {
    template.reps = 12;
    exercise.name = "Edited exercise";
    const next = generatePlan(preferences);
    if (!next.ok) throw new Error(next.message);
    expect([next.plan.template.reps, next.plan.exercises[0].name]).toEqual([
      reps,
      name,
    ]);
  } finally {
    template.reps = reps;
    exercise.name = name;
  }
});

test.each([
  [{ days: ["Mon", "Mon"] }, "days"],
  [{ days: ["Tuesday"] }, "days"],
  [{ equipment: ["Other", "Machines"] }, "equipment"],
  [{ duration: "25" }, "duration"],
] as const)(
  "unsupported selections %j identify the field to edit",
  (changes, field) => {
    expect(generatePlan({ ...preferences, ...changes })).toMatchObject({
      ok: false,
      field,
      message: expect.any(String),
    });
  },
);

test("the demonstration catalogue and its three templates pass release validation", () => {
  expect(() => validateCatalogue(catalogue.exercises, templates)).not.toThrow();
  expect(catalogue.review).toBeNull();
});

test.each([
  [{ id: "leg-press" }, /duplicate/i],
  [{ source: "http://example.com" }, /source/i],
  [{ source: "https://x:y@example.com" }, /source/i],
  [{ loadBasis: "each-dumbbell-kg" }, /load basis/i],
  [{ instruction: "" }, /invalid exercise/i],
  [{ alternatives: ["missing"] }, /alternative/i],
  [{ alternatives: ["leg-press"] }, /alternative/i],
  [{ alternatives: ["machine-chest-press"] }, /alternative/i],
  [
    { alternatives: ["dumbbell-floor-press", "dumbbell-floor-press"] },
    /alternative/i,
  ],
] as const)(
  "invalid exercise %j fails validation before release",
  (change, message) => {
    const [first, ...other] = catalogue.exercises;
    expect(() =>
      validateCatalogue([{ ...first, ...change }, ...other], templates),
    ).toThrow(message);
  },
);

test.each([
  [{ slots: [["missing"], ["leg-press"], ["seated-cable-row"]] }, /slot/i],
  [{ slots: [["machine-chest-press"], ["leg-press"], ["leg-press"]] }, /slot/i],
  [{ warmupSeconds: 0 }, /timing/i],
  [{ restSeconds: 0 }, /timing/i],
  [{ restSeconds: 59 }, /target/i],
  [{ restSeconds: 121 }, /target/i],
  [{ minutes: 45 }, /supported duration/i],
  [{ reps: 7 }, /target/i],
  [{ reps: 99 }, /target/i],
  [{ sets: 3, setupSeconds: 60, warmupSeconds: 120 }, /target/i],
  [{ setupSeconds: 1200 }, /timing/i],
] as const)(
  "invalid template %j fails validation before release",
  (change, message) => {
    const [first, ...other] = templates;
    expect(() =>
      validateCatalogue(catalogue.exercises, [
        { ...first, ...change },
        ...other,
      ]),
    ).toThrow(message);
  },
);
