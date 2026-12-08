// Zod's `.catch()` supplies a fallback value; it is not a Promise method.
// oxlint-disable promise/prefer-await-to-then, promise/valid-params
import { z } from "zod/v4";

/** Drop a malformed optional param rather than fail the route. */
const NO_VALUE = undefined;

/** The activities page: what is planned, or what has happened. */
export const activitySearchSchema = z.object({
  due: z.enum(["overdue", "today", "week"]).optional().catch(NO_VALUE),
  months: z.number().int().min(1).max(120).optional().catch(NO_VALUE),
  page: z.number().int().min(1).default(1).catch(1),
  q: z.string().optional().catch(NO_VALUE),
  type: z.string().optional().catch(NO_VALUE),
  view: z.enum(["open", "done"]).default("open").catch("open"),
});

export type ActivitySearch = z.infer<typeof activitySearchSchema>;
