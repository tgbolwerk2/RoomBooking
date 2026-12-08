/**
 * Put your custom overrides or transformations here.
 * Changes to this file will NOT be overwritten.
 */
import { z } from "zod/v4";
import { ZAddresses as ZAddresses_generated } from "./generated/Addresses";

export const ZAddresses = ZAddresses_generated;

export type TAddresses = z.infer<typeof ZAddresses>;
