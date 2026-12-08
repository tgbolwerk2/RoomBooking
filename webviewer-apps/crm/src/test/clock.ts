import { afterEach, beforeEach, vi } from "vitest";

import { TODAY } from "./crm-scenario";

/**
 * Freeze the date, and only the date, at the scenario's "today", so overdue
 * and "this week" mean the same thing on every run. Timers stay real, so
 * debounced searches and React Query behave as they do in the app.
 */
export const freezeScenarioClock = () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: TODAY, toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
};
