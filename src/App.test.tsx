// @vitest-environment jsdom
import { IDBFactory } from "fake-indexeddb";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./App";

beforeEach(() => vi.stubGlobal("indexedDB", new IDBFactory()));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test.each([
  ["/", "FitRaho"],
  ["/onboarding", "Onboarding"],
  ["/plan", "Plan"],
  ["/workout", "Workout"],
  ["/history", "History"],
  ["/summary", "Summary"],
  ["/settings", "Settings"],
])(
  "%s renders its page heading inside the main landmark",
  async (path, heading) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    );

    const title = await screen.findByRole("heading", {
      level: 1,
      name: heading,
    });
    expect(screen.getByRole("main").contains(title)).toBe(true);
  },
);
