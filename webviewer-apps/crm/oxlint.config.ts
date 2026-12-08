import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";
import react from "ultracite/oxlint/react";

export default defineConfig({
  extends: [core, react],
  // Generated: env.d.ts by the dev server, the schema tree by `adk typegen`.
  // shadcn owns src/components/ui and its use-mobile hook, and a re-add
  // restores its own style, so linting them is churn.
  ignorePatterns: [
    "env.d.ts",
    "src/config/schemas/**",
    "src/components/ui/**",
    "src/hooks/use-mobile.ts",
  ],
  overrides: [
    {
      // Written by `shadcn add`, and rewritten verbatim on every re-add.
      files: ["src/components/ui/**"],
      rules: {
        "func-style": "off",
        "import/consistent-type-specifier-style": "off",
        "react/function-component-definition": "off",
        "sort-keys": "off",
      },
    },
  ],
  rules: {
    "react/react-in-jsx-scope": "off",
  },
});
