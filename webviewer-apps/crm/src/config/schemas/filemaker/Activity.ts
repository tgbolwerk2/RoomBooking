/**
 * Put your custom overrides or transformations here.
 * Changes to this file will NOT be overwritten.
 */
import { z } from "zod/v4";
import { ZActivity as ZActivity_generated } from "./generated/Activity";

export const ZActivity = ZActivity_generated;

export type TActivity = z.infer<typeof ZActivity>;
