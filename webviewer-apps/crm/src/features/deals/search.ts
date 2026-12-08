// Zod's `.catch()` supplies a fallback value; it is not a Promise method.
// oxlint-disable promise/prefer-await-to-then, promise/valid-params
import { z } from "zod/v4";

/** Drop a malformed optional param rather than fail the route. */
const NO_VALUE = undefined;

/** The pipeline page: the board of open deals, or the closed ones. */
export const pipelineSearchSchema = z.object({
  outcome: z.enum(["Won", "Lost"]).optional().catch(NO_VALUE),
  page: z.number().int().min(1).default(1).catch(1),
  q: z.string().optional().catch(NO_VALUE),
  view: z.enum(["board", "closed"]).default("board").catch("board"),
});

export type PipelineSearch = z.infer<typeof pipelineSearchSchema>;
