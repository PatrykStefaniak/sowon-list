# Sowon List frontend

Sowon List provides title-based deal search, price and discount filters, and a
localStorage wishlist with target prices and discounts.

This app uses React, TypeScript, TanStack Start, React Query, shadcn components,
and SCSS. Tailwind supplies the utility styles used by the shadcn components.

## Run locally

```sh
npm install
npm run dev
```

## Checks

```sh
npm run build
npm test
npm run typecheck
```

Run the app through its Vite/TanStack runtime (normally on port 5173); it is not
a static Vite SPA.
The store catalog comes from the Spring backend's `GET /api/stores`. Start the
backend and its PostgreSQL database for local catalog access. The frontend server
defaults to `http://localhost:8080` in development. Set the server-side
`SOWON_BACKEND_ORIGIN` environment variable for production, preview, or a
different development backend address.

Deal search and saved deal links still use CheapShark. Store filters use the
provider IDs supplied by the backend. The app can show a cached copy of the
last successful catalog response while refreshing or if the request fails.
Wishlist data still uses the browser's `sowon-wishlist` localStorage key.

Shared app styles are in `src/styles.scss`. Keep custom styles in an SCSS
partial beside their component group or feature page, and load each partial
once with `@use` in `src/styles.scss`. Components styled only with utilities
don't need a partial. Tailwind and the shadcn theme stay in `src/tailwind.css`,
which loads before the app stylesheet.

## Frontend organization

`src/routes/index.tsx` registers the home page. The wishlist page calls
`useStores` to load the catalog into Redux after hydration. The deal search
query lives in `src/features/wishlist`. Reusable UI primitives live in
`components/common`; shadcn's UI
alias points there as well.

Import values and types explicitly from their defining modules. Use inline
`export const`, `export type`, and `export interface` declarations. Default
exports remain for framework entry points and configuration. React components
accept refs as props. Do not edit the generated `src/routeTree.gen.ts`.
