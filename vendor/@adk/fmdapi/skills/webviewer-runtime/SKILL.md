---
name: "webviewer-runtime"
description: >
  Use @adk/fmdapi in FileMaker Web Viewer and WebDirect runtime code.
  Covers window.FileMaker availability, fmBridge for Vite dev forwarding,
  buffered Web Viewer commands, registerWebViewerCommand, useWebViewerCommand,
  FileMaker-to-JavaScript events, and the TanStack Router history WebDirect
  requires.
metadata:
  type: core
  library: "@adk/fmdapi"
  library_version: "0.1.0"
sources:
  - "proofsh/forge:packages/fmdapi/src/fm-fetch.ts"
  - "proofsh/forge:packages/fmdapi/src/fm-bridge.ts"
  - "proofsh/forge:packages/fmdapi/src/commands.ts"
  - "proofsh/forge:packages/fmdapi/src/react.ts"
  - "proofsh/forge:apps/cli-mcp/template/vite-wv/src/router.tsx"
---

# Web Viewer Runtime

## Setup

Use `fmBridge()` only for local Vite development: it gives the dev page a `window.FileMaker.PerformScriptAsync` that reaches the file FileMaker Pro has open. Built HTML runs in the real FileMaker Web Viewer or WebDirect runtime, which provides that function itself.

That function exists from FileMaker Pro 26.1. Anyone who opens a built app in FileMaker Pro 26.0 or earlier gets an error saying `fmFetch` needs FileMaker Pro 26.1 or later, so state that requirement to the app's users.

```ts
import { fmBridge } from "@adk/fmdapi/vite";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [fmBridge()],
});
```

## Core Patterns

### Register FileMaker-to-Web Viewer commands

```ts
import { initWebViewerCommands, registerWebViewerCommand } from "@adk/fmdapi";

initWebViewerCommands();

const unregister = registerWebViewerCommand("refreshContacts", () => {
	window.dispatchEvent(new CustomEvent("contacts:refresh"));
});

window.addEventListener("beforeunload", unregister);
```

Web Viewer commands are the reverse direction from `fmFetch`: FileMaker calls JavaScript in the Web Viewer.

### Use the React command helper

```tsx
import { useWebViewerCommand } from "@adk/fmdapi/react";
import { useQueryClient } from "@tanstack/react-query";

export function ContactCommands() {
	const queryClient = useQueryClient();

	useWebViewerCommand("refreshContacts", () => {
		void queryClient.invalidateQueries({ queryKey: ["contacts"] });
	});

	return null;
}
```

Prefer the package command registry over hand-written `window` globals.

### Load initial props before the first route

```ts
import { fmFetch } from "@adk/fmdapi";
import { z } from "zod/v4";

const initialPropsSchema = z.object({
	initialRoute: z.string().optional(),
	isWebDirect: z.boolean().optional(),
});

const initialProps = initialPropsSchema.parse(
	await fmFetch("ADK_get_initial_props", {}),
);
```

Use this template-level pattern for FileMaker context the app must know before route creation, such as WebDirect flags. Let FileMaker calculate those values instead of browser sniffing.

## Common Mistakes

### CRITICAL Using hash or browser history with TanStack Router

Wrong:

```ts
import { createHashHistory, createRouter } from "@tanstack/react-router";

window.location.hash = initialRoute;

createRouter({ history: createHashHistory(), routeTree });
```

Correct:

```ts
import { createMemoryHistory, createRouter } from "@tanstack/react-router";

createRouter({
	history: createMemoryHistory({ initialEntries: [initialRoute ?? "/"] }),
	routeTree,
});
```

An app that must load in WebDirect has to use `createMemoryHistory`. WebDirect serves the web viewer from a `blob:` URL, and hash and browser history build links from its path, so every link 404s there even though the app works in FileMaker Pro and FileMaker Go. Apps created by earlier versions of `adk app add` use hash history; replace it as above and remove any other code that reads or writes `window.location.hash`.

Source: proofsh/forge:apps/cli-mcp/template/vite-wv/src/router.tsx

### HIGH Calling runtime APIs before FileMaker exists

Wrong:

```ts
import { callFMScript } from "@adk/fmdapi";

callFMScript("Load Contacts", { limit: 25 });
```

Correct:

```ts
import { fmFetch } from "@adk/fmdapi";

const contacts = await fmFetch("Load Contacts", { limit: 25 });
```

`callFMScript` requires `window.FileMaker` immediately; `fmFetch` retries initial FileMaker availability before failing.

Source: proofsh/forge:packages/fmdapi/src/fm-fetch.ts

### MEDIUM Expecting fmBridge in production builds

Wrong:

```ts
import { fmBridge } from "@adk/fmdapi/vite";

export default defineConfig({
	plugins: [fmBridge()],
});
```

Correct:

```ts
import { fmBridge } from "@adk/fmdapi/vite";

export default defineConfig({
	plugins: [fmBridge()],
});
```

`fmBridge()` is correct in `vite.config.ts`, but it only applies during `vite serve`; deploy built HTML into FileMaker for real runtime access.

Source: proofsh/forge:packages/fmdapi/src/fm-bridge.ts

### MEDIUM Assigning Web Viewer commands directly

Wrong:

```ts
window.adk.openRecord = (recordId: string) => {
	window.dispatchEvent(new CustomEvent("open-record", { detail: recordId }));
};
```

Correct:

```ts
import { registerWebViewerCommand } from "@adk/fmdapi";

registerWebViewerCommand("openRecord", (recordId: string) => {
	window.dispatchEvent(new CustomEvent("open-record", { detail: recordId }));
});
```

The command registry defaults `allowDirectAssignment` to false and buffers calls before handlers register.

Source: proofsh/forge:packages/fmdapi/src/commands.ts

### HIGH Bypassing command abstractions

Wrong:

```ts
window.refreshContacts = () => {
	void window.dispatchEvent(new CustomEvent("contacts:refresh"));
};
```

Correct:

```tsx
import { useWebViewerCommand } from "@adk/fmdapi/react";

export function ContactCommands() {
	useWebViewerCommand("refreshContacts", () => {
		window.dispatchEvent(new CustomEvent("contacts:refresh"));
	});

	return null;
}
```

Use Web Viewer commands for FileMaker-to-JavaScript calls; avoid direct `window.FileMaker` calls or ad hoc globals that bypass the package abstractions.

Source: proofsh/forge:packages/fmdapi/src/commands.ts

## References

See also: `type-safe-data-api/SKILL.md` for generated clients that call FileMaker through this runtime.

See also: `script-actions/SKILL.md` for JavaScript-to-FileMaker calls with `fmFetch` and `callFMScript`.

