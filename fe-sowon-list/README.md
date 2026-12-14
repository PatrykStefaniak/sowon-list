# Sowon List frontend

Sowon List provides title-based deal search, price and discount filters, and a
an account wishlist with target prices.

This app uses React, TypeScript, TanStack Router, React Query, shadcn components,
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

Vite runs on port 5173 by default and forwards `/api/*` requests to
`http://localhost:8080`. Run Spring and its PostgreSQL database to use the API.
Set `SOWON_BACKEND_ORIGIN` to point Vite at a different backend in development
or production preview (`npm run preview`).

The browser calls Spring's `GET /api/stores` and `GET /api/deals/search`.
The catalog displays regional stores above US-only stores. Both groups are
selectable, but the backend currently only returns US deals. Search URLs use
catalog IDs such as `cheapshark:1`; old numeric IDs still work. Saved deal links
still redirect through CheapShark.
The app can show a cached copy of both groups while refreshing or if the
request fails.
The signed-in wishlist is loaded and saved through `/api/wishlist/items`.
Search is public. Wishlist writes use the session cookie and a CSRF token.
Saved prices and availability are stored snapshots, not live checks. The old
browser-local wishlist is not imported; add those listings again while signed in.

For local signup and password recovery testing, run an SMTP capture service
such as Mailpit on port 1025. The confirmation email opens
`http://localhost:5173/verify-email#token=…` and asks for the original signup
password. The recovery email opens `http://localhost:5173/reset-password#token=…`
and asks for a new password.

For Google sign-in, open Vite at `http://localhost:5173` so it uses the same
hostname as the default Spring callback. Configure the OAuth client and SPA
return origin as described in the [Google sign-in API](../bc-sowon-list/API.md#google-sign-in).

## Production hosting

`npm run build` writes a static frontend to `dist/`. Serve that directory and
forward `/api/*` to Spring from the same public origin, preserving the path and
query string. Route API requests before any frontend fallback to `index.html`.
Serve `index.html` for direct visits to `/verify-email` and `/reset-password` so
email links can open their dialogs. Set `SOWON_AUTH_VERIFICATION_URL` and
`SOWON_AUTH_RECOVERY_URL` on Spring to the corresponding public frontend URLs
without a fragment.
The Vite proxy is for local development and preview; no frontend server is
required in production.

## Styling

Shared app styles are in `src/styles.scss`. Keep custom styles in an SCSS
partial beside their component group or feature page, and load each partial
once with `@use` in `src/styles.scss`. Components styled only with utilities
don't need a partial. Tailwind and the shadcn theme stay in `src/tailwind.css`,
which loads before the app stylesheet.

## Frontend organization

`src/routes/index.tsx` registers the home page. The store catalog calls
`useStores` to load the catalog into Redux after mount. The deal search
query lives in `src/features/wishlist`. Reusable UI primitives live in
`components/common`; shadcn's UI
alias points there as well.

Import values and types explicitly from their defining modules. Use inline
`export const`, `export type`, and `export interface` declarations. Default
exports remain for framework entry points and configuration. React components
accept refs as props. Do not edit the generated `src/routeTree.gen.ts`.
