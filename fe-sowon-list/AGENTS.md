# Frontend agent guide

This file applies to `fe-sowon-list/`. Keep changes within the frontend unless
the task explicitly requires work in the sibling backend project.

## Project and runtime

- Sowon List is a single-page game deal search and wishlist application.
- The stack is React 19, TypeScript, TanStack Start and Router, TanStack Query,
  Vite, Radix/shadcn components, Tailwind CSS v4, and SCSS.
- The single-page product uses TanStack Start SSR and server functions. Preserve
  that runtime unless explicitly asked to change it; do not convert it to a
  static Vite SPA as part of routine frontend work.
- The store catalog comes from the Spring backend through
  `src/lib/stores.functions.ts`; `useStores` loads it into Redux. Deal search
  still calls CheapShark through `src/lib/deals.functions.ts`. Preserve server-side
  validation and the descriptive User-Agent. Live searches require network access.

## Where code belongs

| Location | Responsibility |
| --- | --- |
| `src/routes/index.tsx` | Register `/` and connect the page component. |
| `src/routes/__root.tsx` | Document shell, metadata, stylesheet links, query provider, route boundaries. |
| `src/features/wishlist/wishlist-page.tsx` | Compose the page and coordinate shared search, selection, and wishlist state. |
| `src/features/wishlist/wishlist-queries.ts` | Deal search hook. |
| `src/components/common/` | Reusable UI primitives and controls. |
| `src/components/layout/` | Header and application error/not-found views. |
| `src/components/search/` | Search form, store selection, and filters. |
| `src/components/results/` | Results panel and deal rows. |
| `src/components/wishlist/` | Wishlist panel, items, and target inputs. |
| `src/hooks/` | Shared hooks. |
| `src/lib/` | Utilities, wishlist persistence and rules, server functions, error reporting. |
| `src/test/` | Vitest tests and jsdom setup. |

Organize components by the part of the page they serve. Place reusable controls
in `common/`; avoid redundant `home/` or `common/ui/` layers. Keep routing files
small and put feature orchestration in the existing feature modules. Do not
duplicate state ownership across extracted section components.

The `@/` alias resolves to `src/`. The shadcn UI alias in `components.json`
resolves to `@/components/common`; keep it aligned with component locations.

## Imports, exports, and types

- Import only the symbols a file uses, directly from their defining modules.
  Avoid namespace imports such as `import * as React`, blanket re-exports, and
  component barrel files.
- Mark type-only imports with `import type` or inline `type` specifiers.
- Export values, functions, hooks, and components at their declarations using
  `export const`. Export types with `export type` or `export interface`.
- Do not collect local exports in an `export { ... }` block at the end of a file.
- Keep required default exports for framework entry points and configuration.
  `export default const` is invalid syntax; use a valid default-export expression
  where required and named const exports for application code.
- Const declarations are not hoisted. Place declarations before configuration
  that evaluates references to them during module initialization.
- Preserve the strict TypeScript configuration, including checked indexed access
  and exact optional property types. Model missing values explicitly rather than
  weakening compiler options or introducing `any` to bypass errors.
- Follow `.prettierrc`: double quotes, semicolons, trailing commas, 100-column
  print width. ESLint enforces explicit imports and declaration-site exports.

## React and dependency APIs

- Components accept `ref` as a prop in React 19. Preserve forwarding to the
  actual DOM or Radix element, callback refs, focus behavior, and `asChild`
  composition when modifying wrappers.
- Use `ComponentRef` when an inferred component instance type is needed, and
  appropriate ref-aware prop types. Do not reintroduce `ElementRef` or
  `forwardRef` wrappers in owned components.
- Use `SubmitEvent`/`SubmitEventHandler` for form submissions rather than the
  deprecated `FormEvent`/`FormEventHandler` types.
- Use the APIs supported by the installed versions: server function
  `.validator(...)` for server function input validation rather than
  `.inputValidator(...)`.
- Check installed declarations and official migration guidance when replacing
  deprecated APIs. Avoid unrelated dependency upgrades during a refactor.

## Behavior and server boundaries

- Do not add temporary UI, placeholder copy, or interim workarounds for
  unfinished changes. If a change has no effect or introduces a known
  regression, report it in the handoff instead of adding a message to the app.
- Keep query definitions and query keys shared between preloading and rendering
  when using a route preload. Deal search uses `skipToken` until a search is submitted.
- Create the QueryClient inside `getRouter()` for each request. A module-level
  client would share cached data across SSR requests.
- Keep browser-only storage access out of server rendering. Preserve the
  `sowon-wishlist` localStorage key and saved item compatibility unless a task
  explicitly includes a migration.
- Preserve wishlist deduplication by deal ID. A target is hit only when every
  configured target is met; no configured targets means no target alert.
- Preserve the difference between editable search input and submitted queries,
  client-side price/discount filters, and selection of visible deals for adding
  to the wishlist unless asked to change behavior.
- Keep the root `<Outlet />`, query provider, `<HeadContent />`, and `<Scripts />`.
- Preserve the SSR error wrapper in `src/server.ts`, error reporting, and the
  error/CSRF middleware in `src/start.ts`. Append required middleware rather than
  replacing the existing arrays.
- Follow `src/routes/README.md` for file-based routing. Do not put ordinary
  components under `src/routes/` or introduce Next.js/Remix routing conventions.
- Never hand-edit `src/routeTree.gen.ts`; it is generated by TanStack Router.

## Styling and build configuration

- Put shared application styles in `src/styles.scss` and reusable Sass values
  and mixins in `src/styles/_theme.scss`. Keep custom styles alongside their owners:
  use one SCSS partial per component group or feature page by default, and split
  into per-component partials when that clarifies ownership. Utility-only folders
  don't need an SCSS file. Register each partial once with `@use` in
  `src/styles.scss`, not in individual TSX files.
- Preserve existing class names, responsive behavior, accessibility labels, and
  reduced-motion behavior during structural refactors.
- Tailwind v4 and the shadcn theme live in `src/tailwind.css`, which the root route
  loads before `src/styles.scss`. Keep CSS imports at the top, and use oklch for
  theme colors. Load remote fonts through document stylesheet links.
- Use Sass modules such as `sass:string` and `string.unquote`, avoiding deprecated
  global built-ins.
- Read the comments in `vite.config.ts` before changing build configuration.
  `@lovable.dev/vite-tanstack-config` already supplies React, TanStack, Tailwind,
  tsconfig path resolution, and Nitro plugins; do not register them twice.
- Preserve the custom server entry and Worker-compatible bundling. Do not add
  `ssr.external`/`resolve.external` or response/asset compression; hosting handles
  compression at the edge.
- Do not manually edit generated `.output/`, `.wrangler/`, or dependency files
  under `node_modules/`.

## Verification

Run commands from `fe-sowon-list/`:

```sh
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
```

Use the development server when exercising the app; server functions need the
TanStack runtime. `npm run preview` previews a production build.

For code changes, run checks appropriate to the change. Structural refactors
should pass type checking, lint, tests, and a production build. Format touched
files with Prettier; avoid an unrelated repository-wide formatting sweep.
Documentation-only changes do not require the application test/build suite.

Tests cover routing, wishlist rules, page interactions, persistence, and native/
Radix ref forwarding. Keep tests focused on observable behavior. Mock external
searches for deterministic tests; use `src/test/setup.ts` for jsdom browser API
stubs. For UI changes, check empty, loading, error, and populated states as
relevant, plus keyboard interaction and responsive layout.

Report which checks ran and any failures or warnings that remain. Do not claim
checks passed when they could not run, or disable lint/type checks to conceal
problems.
