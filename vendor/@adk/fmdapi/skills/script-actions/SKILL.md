---
name: "script-actions"
description: >
  Call FileMaker scripts from JavaScript with @adk/fmdapi. Covers fmFetch,
  callFMScript, FMScriptOption, script parameters, Exit Script results,
  app-specific success/error contracts, navigation scripts, and transactions
  that DataApi CRUD cannot handle.
metadata:
  type: core
  library: "@adk/fmdapi"
  library_version: "0.1.0"
sources:
  - "proofsh/forge:packages/fmdapi/src/fm-fetch.ts"
  - "proofsh/forge:packages/fmdapi/test/fm-fetch.test.ts"
  - "proofsh/forge:packages/fmdapi/src/adapter.ts"
  - "proofsh/forge:packages/fmdapi/test/webviewer-adapter.test.ts"
---

# Script Actions

## Setup

Use `fmFetch` when JavaScript needs a FileMaker script result.

```ts
import { fmFetch } from "@adk/fmdapi";

type DashboardResult = {
	openInvoices: number;
	overdueInvoices: number;
};

const dashboard = await fmFetch<DashboardResult>("Get Dashboard", {
	accountId: "123",
});
```

The called FileMaker script owns the app-specific success, validation-error, and unexpected-error result contract.

### What the FileMaker script receives

`fmFetch(scriptName, data)` sends `data` as the script parameter and nothing else.
An object arrives as that object, an array as that array, and a string verbatim.
There is no envelope:

```
Set Variable [ $param ; Get ( ScriptParameter ) ]
Set Variable [ $dealId ; JSONGetElement ( $param ; "dealId" ) ]          // correct
Set Variable [ $wrong  ; JSONGetElement ( $param ; "data.dealId" ) ]     // WRONG — returns ""
```

Return the result with `Exit Script [ Result ]`. `fmFetch` performs your script
directly and resolves with what it exited with; nothing calls back into the web
viewer, and there is no callback script in between.

### Checklist for scripts called via fmFetch

1. Read inputs from the top level of `Get ( ScriptParameter )` (see above).
2. Always exit with a result on every code path — including validation
   failures and trapped errors. A script that halts, or exits with nothing,
   resolves the web app's promise as `undefined`.
3. Never return success unconditionally. If the script delegates work
   (e.g. Perform Script on Server, a transaction subscript), check the
   result / `Get(LastError)` and propagate failure in the exit result.
   PSOS against a locally-opened file fails silently — a wrapper that
   ignores that and returns `{"code":"0"}` produces "success with no
   write", which is undebuggable from the JavaScript side.
4. Return a consistent envelope the app can validate, e.g.
   `{"messages":[{"code":"0","message":"success"}],"response":{...}}`
   or your app-specific `{ ok, message }` contract.
5. Never navigate the window the web viewer is in. The script starts on the
   layout holding the web viewer, and that window has to still be on that layout,
   untouched, when the script exits. Get record context from an off-screen window
   or from the server instead (see below).

## Core Patterns

### Fire a script without waiting for a result

```ts
import { FMScriptOption, callFMScript } from "@adk/fmdapi";

callFMScript(
	"Navigate Away From Web Viewer",
	{ layout: "Contacts" },
	FMScriptOption.RESUME,
);
```

Use `callFMScript` only when the Web Viewer app does not need a result.

Deliberate navigation away from the web viewer is the clearest case for it: the
layout change unloads the app, so an `await fmFetch` on that script waits for a
promise nothing is left alive to resolve. Every *other* script — the ones that
touch records and return — must leave the web viewer's window alone.

### Get record context without touching the web viewer's window

A script that has to create, find or loop over records needs to be *on* that
table. It cannot get there with `Go to Layout`: that navigates the window the web
viewer lives in, and the web viewer does not survive it. There are two ways to
stand somewhere else, and which one applies depends on whether the file is hosted.

**An off-screen window.** Works everywhere, including a file opened locally:

```
Set Variable [ $window ; "ctx" ]
New Window [ Style: Document ; Name: $window ; Using layout: "CON__CONTACT_blank" ;
             Height: 1 ; Width: 1 ; Top: 30000 ; Left: 30000 ]
# …the work…
Close Window [ Name: $window ]
Exit Script [ $result ]
```

The web viewer's window never changes layout, so the app keeps running with its
state intact. The cost is that the window is real: close it on **every** exit path,
error branches included, or the script leaves an invisible window behind holding a
found set and its record locks, and the user has no way to see or close it. One
variable for the name, used by both steps, is what keeps them from drifting apart.

**Perform Script on Server.** Only for a hosted file, and the server session has
its own context entirely, so the client's windows are never involved:

```
Perform Script on Server [ "Bulk Edit Contacts (server)" ;
                           Parameter: $param ; Wait for completion: On ]
Set Variable [ $result ; Get ( ScriptResult ) ]
```

This is the cleaner isolation and it moves the work off the user's machine, but it
is a different session, not a different window. It sees none of the client's
globals, found set, current record or uncommitted edits — everything the script
needs travels in the parameter — and it cannot show a dialog or ask the user
anything. `Wait for completion: On` is what makes the result reachable through
`Get ( ScriptResult )`. Against a locally-opened file it fails, which is the trap
in checklist item 3: a wrapper that does not check the result reports success on a
write that never happened.

### Use scripts for FileMaker transactions

```ts
import { fmFetch } from "@adk/fmdapi";

type CreateInvoiceResult = {
	invoiceId: string;
	status: "created";
};

const result = await fmFetch<CreateInvoiceResult>("Create Invoice With Lines", {
	customerId: "123",
	lines: [{ sku: "A-100", quantity: 2 }],
});
```

Use FileMaker scripts for multi-record mutations, related-record edits, and record-lock-sensitive workflows.

### Let each app define script result envelopes

```ts
import { fmFetch } from "@adk/fmdapi";
import { z } from "zod/v4";

const saveResultSchema = z.object({
	ok: z.boolean(),
	message: z.string().optional(),
});

const result = saveResultSchema.parse(
	await fmFetch("Save Contact Preferences", { contactId: "123" }),
);
```

Validate the shape the FileMaker developer returns; do not assume a universal `fmFetch` result envelope.

## Common Mistakes

### CRITICAL Reading the parameter under a `data` key

Wrong:

```
Set Variable [ $dealId ; JSONGetElement ( Get ( ScriptParameter ) ; "data.dealId" ) ]
```

Correct:

```
Set Variable [ $dealId ; JSONGetElement ( Get ( ScriptParameter ) ; "dealId" ) ]
```

`fmFetch` sends the payload as the script parameter itself. A script that still reads it under `data` gets `""` for every value, does nothing, and can still exit with a success result — the JavaScript side sees a resolved promise and a clean result while nothing was written.

Source: proofsh/forge:packages/fmdapi/src/fm-fetch.ts

### CRITICAL Changing layouts in the web viewer's own window

Wrong:

```
Go to Layout [ "DEV_Contacts Context" ]
Perform Find [ … ]
Replace Field Contents [ … ]
Exit Script [ $result ]
```

Also wrong — going back does not undo it:

```
Go to Layout [ "DEV_Contacts Context" ]
Replace Field Contents [ … ]
Go to Layout [ original layout ]
Exit Script [ $result ]
```

Correct:

```
New Window [ Style: Document ; Name: $window ; Using layout: "DEV_Contacts Context" ;
             Height: 1 ; Width: 1 ; Top: 30000 ; Left: 30000 ]
Perform Find [ … ]
Replace Field Contents [ … ]
Close Window [ Name: $window ]
Exit Script [ $result ]
```

A script called from a web viewer starts on the layout that holds the web viewer,
and both versions above navigate that window. Leaving it on the context layout
leaves the user looking at a layout with no web viewer on it — the app is not
hidden, it is unloaded, and the window is blank. Returning to the original layout
is not the fix: re-entering the layout **reloads the web viewer from scratch**, so
the app restarts and every bit of state it held — the route the user was on, form
input, loaded query data — is gone. Halfway through a call the app made itself,
that reads as a random reset.

Do the work in another window or on the server, as above, and leave the calling
window on its layout.

This is invisible under `pnpm dev`. The browser keeps rendering the page whatever
FileMaker does, so a script that navigates FileMaker looks perfectly healthy in the
dev loop and only fails once the app is deployed into the web viewer. Read the
script's navigation steps; do not rely on the dev server to show you this one.

Source: maintainer interview

### HIGH Using callFMScript when a result is needed

Wrong:

```ts
const result = callFMScript("Calculate Total", { orderId: "123" });
console.log(result.total);
```

Correct:

```ts
import { fmFetch } from "@adk/fmdapi";

const result = await fmFetch<{ total: number }>("Calculate Total", {
	orderId: "123",
});
console.log(result.total);
```

`callFMScript` returns void; `fmFetch` resolves with what the script exited with.

Source: proofsh/forge:packages/fmdapi/src/fm-fetch.ts

### HIGH Bypassing fmFetch to call a script by hand

Wrong:

```ts
window.FileMaker.PerformScript(
	"Load Contacts",
	JSON.stringify({ limit: 25 }),
);
```

Correct:

```ts
import { fmFetch } from "@adk/fmdapi";

const contacts = await fmFetch("Load Contacts", { limit: 25 });
```

`PerformScript` is fire-and-forget and hands back nothing. `fmFetch` performs the script through `FileMaker.PerformScriptAsync`, which resolves with its `Exit Script` result.

Source: proofsh/forge:packages/fmdapi/src/fm-fetch.ts

### MEDIUM Forgetting script options use FileMaker codes

Wrong:

```ts
callFMScript("Open Dialog", {}, "pause");
```

Correct:

```ts
import { FMScriptOption, callFMScript } from "@adk/fmdapi";

callFMScript("Open Dialog", {}, FMScriptOption.PAUSE);
```

Use exported `FMScriptOption` constants instead of invented labels or numeric guesses.

Source: proofsh/forge:packages/fmdapi/src/fm-fetch.ts

### CRITICAL Using CRUD for multi-record transactions

Wrong:

```ts
await InvoiceLayout.create({ fieldData: invoice });
await LineItemLayout.create({ fieldData: lineItem });
```

Correct:

```ts
import { fmFetch } from "@adk/fmdapi";

await fmFetch("Create Invoice With Line Items", {
	invoice,
	lineItems,
});
```

Data API CRUD does not provide FileMaker transactions; use scripts when multiple records must change atomically.

Source: maintainer interview

## References

See also: `type-safe-data-api/SKILL.md` for Data API CRUD and when to switch to scripts.

See also: `webviewer-runtime/SKILL.md` for FileMaker-to-JavaScript Web Viewer commands, the reverse direction from script actions.

