import { z } from "zod/v4";
export const ZFieldValue = z.union([
    z.string(),
    z.number(),
    z.null(),
    z.unknown(),
]);
export const ZFieldData = z.record(z.string(), ZFieldValue);
const ZScriptResponse = z.object({
    scriptResult: z.string().optional(),
    scriptError: z.string().optional(),
    "scriptResult.prerequest": z.string().optional(),
    "scriptError.prerequest": z.string().optional(),
    "scriptResult.presort": z.string().optional(),
    "scriptError.presort": z.string().optional(),
});
export const ZDataInfo = z.object({
    database: z.string(),
    layout: z.string(),
    table: z.string(),
    totalRecordCount: z.number(),
    foundCount: z.number(),
    returnedCount: z.number(),
});
export class FileMakerError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}
