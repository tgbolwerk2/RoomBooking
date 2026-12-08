/**
 * Put your custom overrides or transformations here.
 * Changes to this file will NOT be overwritten.
 */
import { z } from "zod/v4";
import { ZDeal as ZDeal_generated } from "./generated/Deal";

export const ZDeal = ZDeal_generated;

export type TDeal = z.infer<typeof ZDeal>;
