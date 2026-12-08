import path from "node:path";

import { defineConfig } from "vitest/config";

const currentDirectory = import.meta.dirname;

// The dev server injects a runtime script into the page that implements
// window.FileMaker.PerformScriptAsync over a same-origin proxy. Tests install
// that exact script, so they exercise the real page-side bridge, and MSW stands
// in for the Vite proxy. The builder lives in a module the package does not
// export, hence the direct alias into its dist.
const fmBridgeInternals = path.resolve(
  currentDirectory,
  "./node_modules/@adk/fmdapi/dist/fm-bridge.js"
);

export default defineConfig({
  resolve: {
    alias: [
      { find: "@", replacement: path.resolve(currentDirectory, "./src") },
      {
        find: "@adk/fmdapi/internal/fm-bridge",
        replacement: fmBridgeInternals,
      },
    ],
  },
  test: {
    coverage: {
      exclude: [
        "src/config/schemas/**",
        "src/components/ui/**",
        "src/test/**",
        "src/main.tsx",
      ],
      include: ["src/**/*.{ts,tsx}"],
      provider: "v8",
    },
    projects: [
      {
        extends: true,
        test: {
          environment: "happy-dom",
          environmentOptions: {
            happyDOM: {
              // The origin the dev server would be on. Relative fetches made by
              // the bridge runtime resolve against it.
              url: "http://localhost:5175/",
            },
          },
          include: ["src/**/__tests__/**/*.test.{ts,tsx}"],
          name: "dom",
          setupFiles: ["./src/test/setup.ts"],
        },
      },
      {
        // Runs the real fmBridge() Vite plugin in-process, with FileMaker Pro's
        // Agent Access mocked, to hold the dom project's mock to the real proxy.
        extends: true,
        test: {
          environment: "node",
          include: ["src/**/__tests__/**/*.node-test.ts"],
          name: "node",
        },
      },
    ],
    restoreMocks: true,
  },
});
