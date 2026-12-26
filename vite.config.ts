import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  envPrefix: [],
  test: {
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.mjs"],
    coverage: {
      include: ["src/domain/catalogue.ts", "src/domain/workout.ts"],
      reporter: ["text"],
      reportsDirectory: "test-results/vitest",
      thresholds: { branches: 90, perFile: true },
    },
  },
});
