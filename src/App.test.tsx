// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test } from "vitest";
import { App } from "./App";

afterEach(cleanup);

test.each([
  ["/", "SunoBhai"],
  ["/onboarding", "Onboarding"],
  ["/plan", "Plan"],
  ["/workout", "Workout"],
  ["/history", "History"],
  ["/summary", "Summary"],
  ["/settings", "Settings"],
])("%s renders its page heading inside the main landmark", (path, heading) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

  expect(
    within(screen.getByRole("main")).getByRole("heading", {
      level: 1,
      name: heading,
    }),
  ).toBeTruthy();
});
