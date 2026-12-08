<!-- intent-skills:start -->

## Skill Loading

Use the repository’s installed Intent. If it is unavailable, report the missing dependency instead of downloading a replacement. Before editing files for a substantial task:

- Run `pnpm exec intent list` from the workspace root to see available local skills.
- If a listed skill matches the task, run `pnpm exec intent load <package>#<skill>` before changing files.
- Use the loaded `SKILL.md` guidance while making the change.
- Monorepos: when working across packages, run the skill check from the workspace root and prefer the local skill for the package being changed.
- Multiple matches: prefer the most specific local skill for the package or concern you are changing; load additional skills only when the task spans multiple packages or concerns.

<!-- intent-skills:end -->

## ADK Documentation

ADK is a set of packages and opinions designed to work really well with FileMaker. Use the ADK docs as the primary reference for this project: https://www.claris.com/llms.txt

## Data Loading

Always use tanstack/react-query instead of useState and useEffect when loading data or calling FileMaker scripts with fmFetch.

## Routing

Keep TanStack Router on `createMemoryHistory` in `src/router.tsx`. Hash and browser history break every link when the app runs in WebDirect.

## FileMaker Scripts Called From This App

- A script called with `fmFetch` runs in the window holding this web viewer, and must never navigate it. `Go to Layout` unloads the app and leaves a blank window; going back afterwards is not a fix either, because re-entering the layout **reloads the web viewer** and the app restarts with all its state lost.
- To get record context, do the work somewhere else: `New Window` on the context layout, drawn off-screen (`Top: 30000 ; Left: 30000`) and closed on every exit path including error branches, or — for a hosted file — `Perform Script on Server` with `Wait for completion: On`, which has its own session and so sees none of the client's globals, found set or uncommitted edits.
- Neither failure is visible under `pnpm dev`: the browser keeps rendering whatever FileMaker navigates to. Read the script's navigation steps.
- Exit with a result on every path. A script that halts, or exits with nothing, resolves the promise as `undefined`.
- The script parameter is the payload itself, with no envelope: `JSONGetElement ( Get ( ScriptParameter ) ; "yourKey" )`, never `"data.yourKey"`.

## FileMaker Data Layer Contract

- Import generated clients and types — never redefine layout record types: `import { ContactsLayout } from "@/config/schemas/filemaker/client"`, `import type { TContacts } from "@/config/schemas/filemaker/Contacts"`.
- `get()`, `find()`, and `list()` ALL return `data` as an ARRAY of `{ fieldData, recordId, modId }` — for a single record use `res.data[0]`. Only `findOne`/`findFirst`/`maybeFindFirst` return the singular shape.
- `find()` THROWS a `FileMakerError` with `code === "401"` when no records match. Pass `ignoreEmptyResult: true` (or use `maybeFindFirst`) to get an empty result instead of an exception.
- In a find, array entries are OR'd; fields within one query object are AND'd; wrap contains-searches as `*${term}*`. Empty search → use `list()`.
- Number fields are typed `string | number` — coerce before math/compares. Boolean-style flags are number fields `1`/`0` (may arrive `""`); the truthy check is `Number(value) === 1`. Pass numeric find criteria as strings (e.g. `{ Completed: "0" }`).
- Dates are `MM/DD/YYYY` strings (single-digit month/day possible), timestamps `MM/DD/YYYY HH:MM:SS`, times `HH:MM:SS`. Convert both directions for `<input type="date">` / `type="time"`. Clear a field by sending `""`.
- `recordId` (FileMaker-internal, string in responses) is for CRUD calls and URLs. Primary-key UUID fields are what foreign keys reference. Do not mix them up.

## Adding shadcn Components

- Always `pnpm dlx shadcn@latest add <components> --yes --overwrite`. Never use a different package manager's runner (blocked by `devEngines` in package.json), and never omit `--yes --overwrite` — a bare `add` stops on an interactive "overwrite?" prompt that hangs non-interactive agents.
- Leave what it writes under `src/components/ui/` in shadcn's own style — `function` declarations and all. The lint config exempts that directory, and a re-add restores shadcn's version anyway, so converting those files to match the rest of the app is churn that does not survive.

## Theming

Light/dark mode is already wired up: `src/lib/theme.tsx` provides a `ThemeProvider` (mounted in `src/main.tsx`) and a `useTheme` hook, and index.css defines both `:root` and `.dark` variable sets. The default `"system"` theme follows the OS preference automatically.

Do not use `next-themes` (installed as a transitive dependency of some shadcn blocks) — it assumes a Next.js runtime and is the wrong tool inside a FileMaker web viewer. When a shadcn block imports `useTheme` from `next-themes`, rewrite the import to `@/lib/theme` (same hook shape: `theme`, `resolvedTheme`, `setTheme`) and remove the `next-themes` dependency.

# Ultracite Code Standards

This project uses **Ultracite**, a zero-config preset that enforces strict code quality standards through automated formatting and linting.

## Quick Reference

- **Format code**: `pnpm exec ultracite fix`
- **Check for issues**: `pnpm exec ultracite check`
- **Diagnose setup**: `pnpm exec ultracite doctor`

Oxlint + Oxfmt (the underlying engine) provides robust linting and formatting. Most issues are automatically fixable.

---

## Core Principles

Write code that is **accessible, performant, type-safe, and maintainable**. Focus on clarity and explicit intent over brevity.

### Type Safety & Explicitness

- Use explicit types for function parameters and return values when they enhance clarity
- Prefer `unknown` over `any` when the type is genuinely unknown
- Use const assertions (`as const`) for immutable values and literal types
- Leverage TypeScript's type narrowing instead of type assertions
- Use meaningful variable names instead of magic numbers - extract constants with descriptive names

### Modern JavaScript/TypeScript

- Use arrow functions for callbacks and short functions
- Prefer `for...of` loops over `.forEach()` and indexed `for` loops
- Use optional chaining (`?.`) and nullish coalescing (`??`) for safer property access
- Prefer template literals over string concatenation
- Use destructuring for object and array assignments
- Use `const` by default, `let` only when reassignment is needed, never `var`

### Async & Promises

- Always `await` promises in async functions - don't forget to use the return value
- Use `async/await` syntax instead of promise chains for better readability
- Handle errors appropriately in async code with try-catch blocks
- Don't use async functions as Promise executors

### React & JSX

- Use function components over class components
- Call hooks at the top level only, never conditionally
- Specify all dependencies in hook dependency arrays correctly
- Use the `key` prop for elements in iterables (prefer unique IDs over array indices)
- Nest children between opening and closing tags instead of passing as props
- Don't define components inside other components
- Use semantic HTML and ARIA attributes for accessibility:
  - Provide meaningful alt text for images
  - Use proper heading hierarchy
  - Add labels for form inputs
  - Include keyboard event handlers alongside mouse events
  - Use semantic elements (`<button>`, `<nav>`, etc.) instead of divs with roles

### Error Handling & Debugging

- Remove `console.log`, `debugger`, and `alert` statements from production code
- Throw `Error` objects with descriptive messages, not strings or other values
- Use `try-catch` blocks meaningfully - don't catch errors just to rethrow them
- Prefer early returns over nested conditionals for error cases

### Code Organization

- Keep functions focused and under reasonable cognitive complexity limits
- Extract complex conditions into well-named boolean variables
- Use early returns to reduce nesting
- Prefer simple conditionals over nested ternary operators
- Group related code together and separate concerns

### Security

- Add `rel="noopener"` when using `target="_blank"` on links
- Avoid `dangerouslySetInnerHTML` unless absolutely necessary
- Don't use `eval()` or assign directly to `document.cookie`
- Validate and sanitize user input

### Performance

- Avoid spread syntax in accumulators within loops
- Use top-level regex literals instead of creating them in loops
- Prefer specific imports over namespace imports
- Avoid barrel files (index files that re-export everything)
- Use proper image components (e.g., Next.js `<Image>`) over `<img>` tags

### Framework-Specific Guidance

**Next.js:**

- Use Next.js `<Image>` component for images
- Use `next/head` or App Router metadata API for head elements
- Use Server Components for async data fetching instead of async Client Components

**React 19+:**

- Use ref as a prop instead of `React.forwardRef`

**Solid/Svelte/Vue/Qwik:**

- Use `class` and `for` attributes (not `className` or `htmlFor`)

---

## Testing

- Write assertions inside `it()` or `test()` blocks
- Avoid done callbacks in async tests - use async/await instead
- Don't use `.only` or `.skip` in committed code
- Keep test suites reasonably flat - avoid excessive `describe` nesting

## When Oxlint + Oxfmt Can't Help

Oxlint + Oxfmt will catch most mechanical issues automatically. Focus your attention on:

1. **Business logic correctness** - Oxlint + Oxfmt can't validate your algorithms
2. **Meaningful naming** - Use descriptive names for functions, variables, and types
3. **Architecture decisions** - Component structure, data flow, and API design
4. **Edge cases** - Handle boundary conditions and error states
5. **User experience** - Accessibility, performance, and usability considerations
6. **Documentation** - Add comments for complex logic, but prefer self-documenting code

---

Most formatting and common issues are automatically fixed by Oxlint + Oxfmt. Run `pnpm exec ultracite fix` before committing to ensure compliance.
