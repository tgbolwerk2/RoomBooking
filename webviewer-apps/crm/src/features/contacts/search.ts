// Zod's `.catch()` supplies a fallback value; it is not a Promise method.
// oxlint-disable promise/prefer-await-to-then, promise/valid-params
import { z } from "zod/v4";

import { CONTACT_SORTS } from "./api";
import type { ContactSort } from "./api";

/** Drop a malformed optional param rather than fail the route. */
const NO_VALUE = undefined;

const sortKeys = Object.keys(CONTACT_SORTS) as [ContactSort, ...ContactSort[]];

/**
 * The contacts page's search params. Each one falls back on its own when it is
 * missing or malformed, so a bad value never stops the page from rendering.
 */
export const contactSearchSchema = z.object({
  company: z.string().optional().catch(NO_VALUE),
  dir: z.enum(["asc", "desc"]).default("asc").catch("asc"),
  page: z.number().int().min(1).default(1).catch(1),
  q: z.string().optional().catch(NO_VALUE),
  sort: z.enum(sortKeys).default("name").catch("name"),
  status: z.string().optional().catch(NO_VALUE),
});

export type ContactSearch = z.infer<typeof contactSearchSchema>;
