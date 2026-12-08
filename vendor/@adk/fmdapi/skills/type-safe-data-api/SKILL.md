---
name: "type-safe-data-api"
description: >
  Read, find, create, update, and delete FileMaker records from a Web Viewer
  app using ADK typegen output, inferred layout types, DataApi,
  WebViewerAdapter, TanStack Query, and the script-backed
  ADK_execute_data_api flow.
metadata:
  type: core
  library: "@adk/fmdapi"
  library_version: "0.1.0"
sources:
  - "proofsh/forge:packages/fmdapi/src/client.ts"
  - "proofsh/forge:packages/fmdapi/src/adapter.ts"
  - "proofsh/forge:apps/cli-mcp/src/cli/typegen/build-schema.ts"
  - "proofsh/forge:apps/cli-mcp/src/cli/typegen/build-layout-client.ts"
  - "proofsh/forge:apps/cli-mcp/tests/typegen-webviewer.test.ts"
---

# Type-Safe Data API

## Setup

Use ADK typegen output as the source of truth for layout fields, value lists, and record types.

```ts
import type { TContacts } from "@/config/schemas/filemaker/Contacts";
import { ContactsLayout } from "@/config/schemas/filemaker/client";

const response = await ContactsLayout.find({
	query: { Status: "Active" },
	limit: 25,
});

const firstContact: TContacts | undefined = response.data[0]?.fieldData;
```

The generated client uses `DataApi` and `WebViewerAdapter` internally with `ADK_execute_data_api`.

## Core Patterns

### Infer component props from generated types

```tsx
import type { TContacts } from "@/config/schemas/filemaker/Contacts";

type ContactRowProps = {
	contact: TContacts;
};

export function ContactRow({ contact }: ContactRowProps) {
	return <span>{contact.Name}</span>;
}
```

Never redefine layout record types in app code. Import generated `T...` types or infer from generated Zod schemas.

### Fetch one record by recordId

```ts
import { ContactsLayout } from "@/config/schemas/filemaker/client";

const res = await ContactsLayout.get({ recordId: Number(recordId) });
const record = res.data[0]; // data is an ARRAY even for get()
if (!record) {
	// treat as not found
}
const contact = record?.fieldData;
```

`get()`, `find()`, and `list()` all share the same response shape: `data` is always an array of `{ fieldData, recordId, modId }`. Only `findOne`, `findFirst`, and `maybeFindFirst` return the singular shape.

### Read related records through a portal

```ts
import { ContactsLayout } from "@/config/schemas/filemaker/client";

export async function loadOrdersPage(contactId: number, page: number) {
	const res = await ContactsLayout.get({
		recordId: contactId,
		portalRanges: { Orders: { offset: page * 25 + 1, limit: 25 } },
	});
	const record = res.data[0];
	const orders = record?.portalData.Orders ?? [];
	const ordersInfo = record?.portalDataInfo?.find(
		(info) => (info.portalObjectName ?? info.table) === "Orders",
	);
	return { orders, totalOrders: ordersInfo?.foundCount ?? orders.length };
}
```

Related records come only from portals placed on the layout, in the portal's own sort and filter. Key `portalRanges` by the same names `portalData` uses: the portal's object name, or its table occurrence name when it has none. `portalRanges` works on `get`, `list` and `find`. `foundCount` in `portalDataInfo` is the portal's full related count, so compare it with the rows you received to tell whether there are more pages.

`offset` replaces the portal's "Initial row" setting rather than adding to it.

### Load records with TanStack Query

```tsx
import { ContactsLayout } from "@/config/schemas/filemaker/client";
import { useQuery } from "@tanstack/react-query";

export function useContactsPage(page: number) {
	return useQuery({
		queryKey: ["contacts", { page }],
		queryFn: () =>
			ContactsLayout.find({
				query: { Status: "Active" },
				limit: 25,
				offset: page * 25 + 1,
			}),
	});
}
```

Prefer TanStack Query over hand-rolled `useEffect` loading because FileMaker data often needs refetching after scripts or mutations.

### Mutate single records with generated clients

```ts
import { ContactsLayout } from "@/config/schemas/filemaker/client";

await ContactsLayout.update({
	recordId: 42,
	fieldData: {
		Status: "Inactive",
	},
});
```

Use generated field and value-list types so changed FileMaker layout metadata breaks TypeScript in the right places.

### Use FileMaker scripts for transactional mutations

```ts
import { fmFetch } from "@adk/fmdapi";

await fmFetch("Deactivate Contact And Related Orders", {
	contactId: 42,
});
```

Data API CRUD is not transactional. Use FileMaker scripts when multiple related records must change together or record locks matter.

## Common Mistakes

### HIGH Treating get() as returning a single record

Wrong:

```ts
const res = await ContactsLayout.get({ recordId: 42 });
const contact = res.data.fieldData; // undefined — data is an array
```

Correct:

```ts
const res = await ContactsLayout.get({ recordId: 42 });
const contact = res.data[0]?.fieldData;
```

Despite the singular name, `get()` returns the same `data: FMRecord[]` shape as `find()` and `list()`. Use `res.data[0]` and handle the not-found case, or use `findFirst`/`maybeFindFirst` when you want a singular result.

Source: proofsh/forge:packages/fmdapi/src/adapter.ts

### HIGH Reading portal rows without a portal limit

Wrong:

```ts
const res = await ContactsLayout.get({ recordId: 42 });
const orders = res.data[0]?.portalData.Orders ?? [];
// may hold only the 5 rows the portal is drawn tall enough to show
```

Correct:

```ts
const res = await ContactsLayout.get({
	recordId: 42,
	portalRanges: { Orders: { limit: 100 } },
});
const orders = res.data[0]?.portalData.Orders ?? [];
```

With no `limit` for a portal, FileMaker sizes the result from the portal object on the layout. If "Allow vertical scrolling" is off, you get only the portal's visible "Number of rows". If it is on, you get every related row up to 50. An explicit `limit` is honoured either way and is not capped at 50, so pass one whenever the app needs more than the first screenful, and page with `offset`. A short `portalData` array with no error is the symptom: check `portalDataInfo[].foundCount` before concluding the record has no more related rows.

Turning on vertical scrolling only raises the default to 50; it does not replace a `limit`. To check or change it, the portal's `allowVerticalScrolling` setting is the "Allow vertical scrolling" checkbox (see `filemaker help layout update`). Its neighbour `scrollBarVisibility` does not affect what the Data API returns.

Source: proofsh/forge:packages/fmdapi/src/adapter.ts

### HIGH Letting an empty find crash the app

Wrong:

```ts
const res = await ContactsLayout.find({ query: { Status: "Archived" } });
// throws FileMakerError code "401" when nothing matches
```

Correct:

```ts
const res = await ContactsLayout.find({
	query: { Status: "Archived" },
	ignoreEmptyResult: true,
});
// res.data is [] when nothing matches
```

FileMaker reports "no records match" as error 401. Pass `ignoreEmptyResult: true` (or use `maybeFindFirst`) on every find path where an empty result is a normal outcome.

Source: proofsh/forge:packages/fmdapi/src/client.ts

### CRITICAL Using server Data API assumptions

Wrong:

```ts
const response = await fetch(
	"/fmi/data/vLatest/databases/MyFile/layouts/Contacts/records",
);
const payload = await response.json();
```

Correct:

```ts
import { ContactsLayout } from "@/config/schemas/filemaker/client";

const payload = await ContactsLayout.list({ limit: 25 });
```

`WebViewerAdapter` calls FileMaker through the ADK script-backed Execute Data API flow; FileMaker Server Data API does not need to be enabled.

Source: proofsh/forge:packages/fmdapi/src/adapter.ts

### CRITICAL Redefining generated layout types

Wrong:

```tsx
type Contact = {
	Name: string;
	Status: "Active" | "Inactive";
};

export function ContactRow({ contact }: { contact: Contact }) {
	return <span>{contact.Name}</span>;
}
```

Correct:

```tsx
import type { TContacts } from "@/config/schemas/filemaker/Contacts";

export function ContactRow({ contact }: { contact: TContacts }) {
	return <span>{contact.Name}</span>;
}
```

Generated layout and value-list types must remain the source of truth so FileMaker field changes surface throughout the app.

Source: proofsh/forge:apps/cli-mcp/src/cli/typegen/build-schema.ts

### HIGH Bypassing generated clients by default

Wrong:

```ts
import { DataApi, WebViewerAdapter } from "@adk/fmdapi";

export const contacts = DataApi({
	adapter: new WebViewerAdapter({ scriptName: "ADK_execute_data_api" }),
	layout: "Contacts",
});
```

Correct:

```ts
import { ContactsLayout } from "@/config/schemas/filemaker/client";

const contacts = await ContactsLayout.list({ limit: 25 });
```

Custom clients are acceptable only for a concrete reason; keep generated types and typegen config as the default path.

Source: proofsh/forge:apps/cli-mcp/src/cli/typegen/build-layout-client.ts

### HIGH Using listAll or findAll casually

Wrong:

```ts
const contacts = await ContactsLayout.listAll();
```

Correct:

```ts
const contactsPage = await ContactsLayout.find({
	query: { Status: "Active" },
	limit: 50,
	offset: 1,
});
```

`listAll` and `findAll` can load unknown volumes of FileMaker records; use pagination, targeted finds, or explicit user approval for full loads.

Source: proofsh/forge:packages/fmdapi/src/client.ts

### HIGH Loading data with manual useEffect

Wrong:

```tsx
const [contacts, setContacts] = useState([]);

useEffect(() => {
	ContactsLayout.list({ limit: 25 }).then((response) => {
		setContacts(response.data);
	});
}, []);
```

Correct:

```tsx
const contactsQuery = useQuery({
	queryKey: ["contacts", { limit: 25 }],
	queryFn: () => ContactsLayout.list({ limit: 25 }),
});
```

TanStack Query should own loading, caching, and refetching for Data API reads in React apps.

Source: maintainer interview

### HIGH Using broad layouts for large reads

Wrong:

```ts
const response = await ContactsLayout.list({ limit: 500 });
```

Correct:

```ts
const response = await ContactsListLayout.list({
	limit: 100,
	offset: currentPage * 100 + 1,
});
```

FileMaker Data API responses are layout-shaped; use layouts with only the fields the UI needs for larger result sets.

Source: maintainer interview

### HIGH Using unsupported adapter methods for scripts

Wrong:

```ts
await adapter.executeScript({
	layout: "Contacts",
	script: "Do Transaction",
});
```

Correct:

```ts
import { fmFetch } from "@adk/fmdapi";

await fmFetch("Do Transaction", { recordIds: ["1", "2"] });
```

`WebViewerAdapter.executeScript()` throws; use `fmFetch` or `callFMScript` for scripts.

Source: proofsh/forge:packages/fmdapi/src/adapter.ts

### HIGH Expecting CRUD batching to be transactional

Wrong:

```ts
await Promise.all([
	ContactsLayout.update({ recordId: 1, fieldData: { Status: "Closed" } }),
	OrdersLayout.create({ fieldData: { ContactId: 1 } }),
]);
```

Correct:

```ts
import { fmFetch } from "@adk/fmdapi";

await fmFetch("Close Contact And Create Order", { contactId: 1 });
```

Adapter batching coalesces transport payloads; FileMaker transactions must live in FileMaker scripts.

Source: proofsh/forge:packages/fmdapi/src/adapter.ts

## References

See also: `script-actions/SKILL.md` for transactions and custom FileMaker scripts.

See also: `webviewer-runtime/SKILL.md` for Vite dev forwarding, WebDirect bootstrap context, and FileMaker-to-Web Viewer commands.

