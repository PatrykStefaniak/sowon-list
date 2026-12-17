# Frontend agent guide

This file applies to `fe-sowon-list/`. Keep changes within the frontend unless
the task explicitly requires work in the sibling backend project.

## Project and runtime

- Sowon List is a single-page game deal search and wishlist application.
- The stack is React 19, TypeScript, TanStack Router, TanStack Query,
  Vite, Radix/shadcn components, Tailwind CSS v4, and SCSS.
- The frontend is a static Vite app. Use npm and keep `package-lock.json` in sync.
- Fetch the Spring backend through same-origin `/api/*` requests. The store
  catalog is loaded into Redux; TanStack Query manages deal search. Leave
  external API integrations to the backend.

## Where code belongs

| Location                                    | Responsibility                                               |
| ------------------------------------------- | ------------------------------------------------------------ |
| `src/routes/index.tsx`                      | Register `/` and connect the page component.                 |
| `index.html`, `src/main.tsx`                | Document metadata, global styles, and browser entry point.   |
| `src/routes/__root.tsx`                     | Query and Redux providers, route boundaries.                 |
| `src/features/wishlist/wishlist-page/`      | Page composition, styles, and integration tests by workflow. |
| `src/features/wishlist/home-search.ts`      | Shared URL validation, home route API, and search identity.  |
| `src/features/wishlist/wishlist-queries.ts` | Deal search hook.                                            |
| `src/features/wishlist/use-wishlist.ts`     | Account-scoped wishlist query and writes.                    |
| `src/components/common/`                    | Reusable UI primitives and controls.                         |
| `src/components/account/`                   | Sign-in, registration, recovery, and account management.     |
| `src/components/layout/`                    | Header and application error/not-found views.                |
| `src/components/search/`                    | Search form, store selection, and filters.                   |
| `src/components/results/`                   | Results panel and deal rows.                                 |
| `src/components/wishlist/`                  | Wishlist panel, items, and target inputs.                    |
| `src/hooks/`                                | Shared hooks.                                                |
| `src/lib/`                                  | Utilities, wishlist rules, API clients and schemas.          |
| `src/test/`                                 | Shared jsdom setup, fixtures, mock API, and page renderer.   |

Organize components by the part of the page they serve. Place reusable controls
in `common/`; avoid redundant `home/` or `common/ui/` layers. Keep routing files
small and put feature orchestration in the existing feature modules. Do not
duplicate state ownership across extracted section components.

Give each component or feature page a kebab-case folder matching its filename,
for example `src/components/search/search-panel/search-panel.tsx`. Keep related
compound primitives together. Keep shared hooks and utilities flat unless they
need supporting files of their own.

Use relative imports within a component folder and `@/` (the `src/` alias)
across component folders. Keep the shadcn UI alias in `components.json` set to
`@/components/common`. Move generated controls into matching folders and update
their imports, including references between controls. Keep only controls in use.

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
- Check installed declarations and official migration guidance when replacing
  deprecated APIs. Avoid unrelated dependency upgrades during a refactor.

## Behavior and server boundaries

- Do not add temporary UI, placeholder copy, or interim workarounds for
  unfinished changes. If a change has no effect or introduces a known
  regression, report it in the handoff instead of adding a message to the app.
- Keep query definitions and query keys shared between preloading and rendering
  when using a route preload. Deal search uses `skipToken` until a search is submitted.
- Keep the QueryClient and Redux store scoped to the router instance.
- Saved wishlist data belongs to the signed-in account and comes only from the
  wishlist API. Do not persist it in browser storage or import the legacy wishlist.
- Identify saved listings by `(storeId, productId, region)`. A target is hit only
  when the listing is available and its known stored price meets the saved target.
- Preserve the difference between editable search input and submitted queries,
  client-side price/discount filters, and selection of visible deals for adding
  to the wishlist unless asked to change behavior.
- Keep the root `<Outlet />`, query and Redux providers, and route error boundaries.
- Follow `src/routes/README.md` for file-based routing. Do not put ordinary
  components under `src/routes/` or introduce Next.js/Remix routing conventions.
- Never hand-edit `src/routeTree.gen.ts`; it is generated by TanStack Router.

## Styling and build configuration

- Import component or page styles once from the owning TSX file, for example
  `import "./search-panel.scss";`. Do not register these files in `src/styles.scss`.
  Skip the stylesheet when utilities and shared styles suffice.
- Reserve `src/styles.scss` for global and shared rules. Use Sass `@use` to
  access values and mixins from `src/styles/_theme.scss` where needed.
- Preserve existing class names, responsive behavior, accessibility labels, and
  reduced-motion behavior during structural refactors.
- Tailwind v4 and the shadcn theme live in `src/tailwind.css`, which the entry point
  loads before `src/styles.scss`. Keep CSS imports at the top, and use oklch for
  theme colors. Load remote fonts through document stylesheet links.
- Use Sass modules such as `sass:string` and `string.unquote`, avoiding deprecated
  global built-ins.
- Keep the TanStack Router plugin ahead of the React plugin in Vite.
- Do not manually edit generated `dist/` or dependency files under `node_modules/`.

## Verification

Run commands from `fe-sowon-list/`:

```sh
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
```

Use Vite development or preview for local requests to the Spring API.
Production hosting serves `dist/` and forwards `/api/*` to Spring on the same origin.

For code changes, run checks appropriate to the change. Structural refactors
should pass type checking, lint, tests, and a production build. Format touched
files with Prettier; avoid an unrelated repository-wide formatting sweep.
Documentation-only changes do not require the application test/build suite.

Colocate tests with their owner: `button.test.tsx` beside `button.tsx`, or
`home-search.test.ts` beside `home-search.ts`. Put cross-component workflows
in `wishlist-page.<workflow>.test.tsx` beside the page. Keep router tests next
to `src/router.tsx`, outside the file-based routes. Do not add empty suites.

Tests cover routing, wishlist rules, page interactions, persistence, and native/
Radix ref forwarding. Keep tests focused on observable behavior. Mock external
searches for deterministic tests; use `src/test/setup.ts` for jsdom browser API
stubs. For UI changes, check empty, loading, error, and populated states as
relevant, plus keyboard interaction and responsive layout.

Report which checks ran and any failures or warnings that remain. Do not claim
checks passed when they could not run, or disable lint/type checks to conceal
problems.
