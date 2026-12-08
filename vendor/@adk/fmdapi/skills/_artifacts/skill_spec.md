# @adk/fmdapi — Skill Spec

`@adk/fmdapi` is the runtime package for FileMaker Web Viewer apps. It lets JavaScript call FileMaker scripts, perform script-backed Data API CRUD, and consume ADK-generated layout clients without requiring FileMaker developers to hand-code calls to `window.FileMaker` themselves.

## Domains

| Domain | Description | Skills |
| ------ | ----------- | ------ |
| Running inside a FileMaker Web Viewer | Browser JavaScript reaches FileMaker through `window.FileMaker`, bridge scripts, Vite dev forwarding, and Web Viewer command callbacks. | webviewer-runtime |
| Reading and writing FileMaker layout data | Web apps use generated layout clients, `DataApi`, and `WebViewerAdapter` for typed CRUD through the ADK Execute Data API script. | type-safe-data-api |
| Calling FileMaker scripts for custom work | Web apps call FileMaker scripts for custom actions, return values, script options, transactions, and workflows outside CRUD. | script-actions |

## Skill Inventory

| Skill | Type | Domain | What it covers | Failure modes |
| ----- | ---- | ------ | -------------- | ------------- |
| webviewer-runtime | core | webviewer-runtime | `window.FileMaker`, `fmBridge`, command registry, buffered FileMaker-to-Web Viewer commands, React command hook | 4 |
| type-safe-data-api | core | type-safe-data-api | `DataApi`, `WebViewerAdapter`, generated clients, generated layout/value-list types, inferred component props, TanStack Query, pagination, layout-shaped payloads | 10 |
| script-actions | core | script-actions | `fmFetch`, `callFMScript`, `FMScriptOption`, script parameters, script results, transactions, custom scripts | 5 |

## Failure Mode Inventory

### webviewer-runtime (4 failure modes)

| # | Mistake | Priority | Source | Cross-skill? |
| - | ------- | -------- | ------ | ------------ |
| 1 | Calling runtime APIs before FileMaker exists | HIGH | `packages/fmdapi/src/fm-fetch.ts` | script-actions |
| 2 | Expecting fmBridge during production build | MEDIUM | `packages/fmdapi/src/fm-bridge.ts`, vite bridge tests | — |
| 3 | Assigning Web Viewer commands directly | MEDIUM | `packages/fmdapi/src/commands.ts` | — |
| 4 | Bypassing command abstractions for FileMaker-to-Web Viewer calls | HIGH | command source, React helper, maintainer interview | — |

### type-safe-data-api (10 failure modes)

| # | Mistake | Priority | Source | Cross-skill? |
| - | ------- | -------- | ------ | ------------ |
| 0a | Treating get() as returning a single record | HIGH | `packages/fmdapi/src/adapter.ts`, field build report | — |
| 0b | Letting an empty find crash the app (401) | HIGH | `packages/fmdapi/src/client.ts`, field build report | — |
| 1 | Using server Data API assumptions | CRITICAL | `packages/fmdapi/src/adapter.ts`, maintainer interview | — |
| 2 | Redefining generated layout types | CRITICAL | typegen schema builder, maintainer interview | — |
| 3 | Bypassing generated clients by default | HIGH | typegen client builder and tests, maintainer interview | — |
| 4 | Using listAll or findAll casually | HIGH | `packages/fmdapi/src/client.ts`, data-api tests, maintainer interview | — |
| 5 | Loading data with manual useEffect | HIGH | maintainer interview | — |
| 6 | Using broad layouts for large reads | HIGH | maintainer interview | — |
| 7 | Using unsupported adapter methods for scripts | HIGH | `packages/fmdapi/src/adapter.ts`, webviewer adapter tests | script-actions |
| 8 | Expecting CRUD batching to be transactional | HIGH | `packages/fmdapi/src/adapter.ts`, maintainer interview | script-actions |

### script-actions (5 failure modes)

| # | Mistake | Priority | Source | Cross-skill? |
| - | ------- | -------- | ------ | ------------ |
| 0 | Reading top-level keys instead of `data.*` in the called script | CRITICAL | `packages/fmdapi/src/fm-fetch.ts`, field build report | — |
| 1 | Using callFMScript when a result is needed | HIGH | `packages/fmdapi/src/fm-fetch.ts`, fm-fetch tests | — |
| 2 | Using PerformScript directly when the script result is needed | HIGH | `packages/fmdapi/src/fm-fetch.ts` | — |
| 3 | Forgetting script options use FileMaker codes | MEDIUM | `packages/fmdapi/src/fm-fetch.ts`, fm-fetch tests | — |
| 4 | Using CRUD for multi-record transactions | CRITICAL | maintainer interview | type-safe-data-api |

## Tensions

| Tension | Skills | Agent implication |
| ------- | ------ | ----------------- |
| Typed CRUD simplicity versus FileMaker transactional correctness | type-safe-data-api <-> script-actions | Agents may compose several CRUD calls for work that should be handled in one FileMaker script. |
| Convenient broad layouts versus Web Viewer payload size | type-safe-data-api <-> webviewer-runtime | Agents may optimize React rendering while ignoring the need for smaller FileMaker layouts, targeted finds, or paginated UI. |
| Browser development convenience versus real Web Viewer runtime | webviewer-runtime <-> type-safe-data-api | Agents may treat the local bridge as production runtime or expect the Vite plugin to ship into the built artifact. |
| Generated type safety versus flexible FileMaker layouts | type-safe-data-api <-> webviewer-runtime | Agents may redefine layout record types in app code instead of importing generated types, hiding field-name drift. |

## Cross-References

| From | To | Reason |
| ---- | -- | ------ |
| webviewer-runtime | script-actions | `fmFetch` needs `window.FileMaker.PerformScriptAsync` to be present, so whether a script result can return to JavaScript depends on the runtime the page is in. |
| script-actions | webviewer-runtime | Use `fmFetch`/`callFMScript` for JavaScript-to-FileMaker calls, and Web Viewer commands for FileMaker-to-JavaScript calls. |
| webviewer-runtime | type-safe-data-api | Generated DataApi clients still use `fmFetch` and `window.FileMaker` through `WebViewerAdapter`. |
| type-safe-data-api | script-actions | Agents need to switch from typed CRUD to FileMaker scripts for transactions, custom actions, and unsupported adapter methods. |
| script-actions | type-safe-data-api | Script-backed workflows often surround CRUD operations and should not duplicate simple DataApi access by hand. |

## Subsystems & Reference Candidates

| Skill | Subsystems | Reference candidates |
| ----- | ---------- | -------------------- |
| webviewer-runtime | — | — |
| type-safe-data-api | — | DataApi method argument and response shapes |
| script-actions | — | — |

## Remaining Gaps

| Skill | Question | Status |
| ----- | -------- | ------ |
| script-actions | What recurring `fmFetch` result-shape conventions should the skill mention, if any, without pretending the package owns them? | open |

## Recommended Skill File Structure

- **Core skills:** `webviewer-runtime`, `type-safe-data-api`, `script-actions`
- **Framework skills:** none
- **Lifecycle skills:** none in `@adk/fmdapi`; setup/scaffold belongs to ADK CLI/MCP guidance
- **Composition skills:** none
- **Reference files:** `type-safe-data-api` may need a compact reference for DataApi method shapes if the generated SKILL.md grows too large

## Composition Opportunities

| Library | Integration points | Composition skill needed? |
| ------- | ------------------ | ------------------------- |
| Vite | `@adk/fmdapi/vite` `fmBridge()` for local FileMaker bridge forwarding during dev | no, covered in webviewer-runtime |
| React | `@adk/fmdapi/react` `useWebViewerCommand` helper | no, mention as optional helper under webviewer-runtime |
| TanStack Query | Recommended application pattern for loading/refetching DataApi results | no, mention under type-safe-data-api |

## Repo-Level Follow-Up

The WebDirect and initial props bootstrap pattern belongs with the ADK Web Viewer template and setup guidance rather than as a standalone `@adk/fmdapi` skill. See `docs/webviewer-initial-props.md` and the Vite Web Viewer template router for the note to preserve.
