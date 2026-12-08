import type { z } from "zod/v4";

/**
 * A record as a layout returns it: every field on the layout present, empty
 * unless overridden. The generated schema rejects a record missing a field, so
 * fixtures start from this rather than listing every field by hand.
 */
export const layoutRecord = <Shape extends z.ZodRawShape>(
  schema: z.ZodObject<Shape>,
  overrides: Partial<z.infer<z.ZodObject<Shape>>> = {}
): z.infer<z.ZodObject<Shape>> =>
  ({
    ...Object.fromEntries(
      Object.keys(schema.shape).map((field) => [field, ""])
    ),
    ...overrides,
  }) as z.infer<z.ZodObject<Shape>>;
