import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

// adk typegen writes src/config/schemas/filemaker and rewrites it on every run.
const typegenOutput = "src/config/schemas/filemaker/**";

export default defineConfig({
  ...ultracite,
  ignorePatterns: [...(ultracite.ignorePatterns ?? []), typegenOutput],
});
