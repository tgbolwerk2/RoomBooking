// Zod's `.catch()` supplies a fallback value; it is not a Promise method.
// oxlint-disable promise/prefer-await-to-then, promise/valid-params
import { z } from "zod/v4";

import { COMPANY_SORTS } from "./api";

/** Drop a malformed optional param rather than fail the route. */
const NO_VALUE = undefined;

export const companySearchSchema = z.object({
  dir: z.enum(["asc", "desc"]).default("asc").catch("asc"),
  page: z.number().int().min(1).default(1).catch(1),
  q: z.string().optional().catch(NO_VALUE),
  sort: z.enum(COMPANY_SORTS).default("name").catch("name"),
});

export type CompanySearch = z.infer<typeof companySearchSchema>;
