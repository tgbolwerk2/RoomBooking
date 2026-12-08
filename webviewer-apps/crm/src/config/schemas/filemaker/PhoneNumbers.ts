/**
 * Put your custom overrides or transformations here.
 * Changes to this file will NOT be overwritten.
 */
import { z } from "zod/v4";
import { ZPhoneNumbers as ZPhoneNumbers_generated } from "./generated/PhoneNumbers";

export const ZPhoneNumbers = ZPhoneNumbers_generated;

export type TPhoneNumbers = z.infer<typeof ZPhoneNumbers>;
