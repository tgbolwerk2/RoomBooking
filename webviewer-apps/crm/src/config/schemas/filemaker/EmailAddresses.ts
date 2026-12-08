/**
 * Put your custom overrides or transformations here.
 * Changes to this file will NOT be overwritten.
 */
import { z } from "zod/v4";
import { ZEmailAddresses as ZEmailAddresses_generated } from "./generated/EmailAddresses";

export const ZEmailAddresses = ZEmailAddresses_generated;

export type TEmailAddresses = z.infer<typeof ZEmailAddresses>;
