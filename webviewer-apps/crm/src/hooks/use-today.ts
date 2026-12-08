import { useState } from "react";

/**
 * The moment the component first rendered, for date windows ("overdue",
 * "this week", "quiet for three weeks"). Read once, so a render stays pure
 * and the live query a date feeds is not rebuilt on every render.
 */
export const useToday = (): Date => {
  // The setter is never needed: the date is fixed for the component's life.
  // oxlint-disable-next-line react/hook-use-state
  const [today] = useState(() => new Date());
  return today;
};
