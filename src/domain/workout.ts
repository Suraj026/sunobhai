import { catalogue, estimateSeconds, templates } from "./catalogue";
import {
  equipment,
  weekdays,
  type Preferences,
  type WorkoutPlan,
} from "./types";

type PlanResult =
  | { ok: true; plan: WorkoutPlan }
  | { ok: false; field: keyof Preferences; message: string };

export function generatePlan(preferences: Preferences): PlanResult {
  if (preferences.experience !== "Beginner") {
    return {
      ok: false,
      field: "experience",
      message:
        "Choose Beginner to preview the available demonstration routine.",
    };
  }

  const days = weekdays.filter((day) => preferences.days.includes(day));
  if (
    days.length !== preferences.days.length ||
    days.length < 1 ||
    days.length > 3 ||
    weekdays.some(
      (day, index) =>
        days.includes(day) &&
        days.includes(weekdays[(index + 1) % weekdays.length]),
    )
  ) {
    return {
      ok: false,
      field: "days",
      message:
        "Choose one to three training days with a rest day between each.",
    };
  }

  const template = templates.find(
    ({ minutes }) => String(minutes) === preferences.duration,
  );
  if (!template) {
    return {
      ok: false,
      field: "duration",
      message: "Choose a 20-, 30- or 45-minute target.",
    };
  }

  const available = equipment.filter((item) =>
    preferences.equipment.includes(item),
  );
  if (available.length !== preferences.equipment.length) {
    return {
      ok: false,
      field: "equipment",
      message: "Choose from the listed equipment options.",
    };
  }

  const exercises = [];
  for (const slot of template.slots) {
    const candidates = slot.map((id) =>
      catalogue.exercises.find((exercise) => exercise.id === id),
    );
    const exercise = candidates.find(
      (item) => item && available.includes(item.equipment),
    );
    if (!exercise) {
      return {
        ok: false,
        field: "equipment",
        message: available.includes("Bench")
          ? "A bench alone has no demonstration plan. Select Machines or Dumbbells if available."
          : "Select Machines or Dumbbells if available to preview a plan.",
      };
    }
    exercises.push(exercise);
  }

  return {
    ok: true,
    plan: {
      id: `demo-v${catalogue.version}-${template.minutes}m-v${template.version}-${days.join("-")}-${available.join("-")}`,
      schemaVersion: 1,
      catalogueVersion: catalogue.version,
      preferences: { ...preferences, days, equipment: available },
      ...structuredClone({ template, exercises }),
      estimatedSeconds: estimateSeconds(template),
    },
  };
}
