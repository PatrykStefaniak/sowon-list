# Sowon List frontend

Sowon List provides title-based deal search, price and discount filters, and
an account wishlist with target prices.

This app uses React, TypeScript, TanStack Router, React Query, shadcn components,
and SCSS. Tailwind supplies the utility styles used by the shadcn components.

## Run locally

```sh
npm install
npm run dev
```

Vite runs on port 5173 by default and forwards `/api/*` requests to
`http://localhost:8080`. Run Spring and its PostgreSQL database to use the API.
Set `SOWON_BACKEND_ORIGIN` to point Vite at a different backend in development
or production preview (`npm run preview`).

The browser calls Spring's `GET /api/stores` and `GET /api/deals/search`.
The country selector uses the backend catalog's active markets. To test both
regional stores locally, start Spring with `SOWON_STEAM_ENABLED=true` and
`SOWON_GOG_ENABLED=true`. No frontend API keys are needed. Both switches are
off by default, leaving US-only sellers available through CheapShark.

Search links such as `/?q=Portal&region=PL` use a two-letter country code;
links without a country default to US. Store filters use catalog IDs such as
`steam`, `gog` or `cheapshark:2`; old numeric IDs still work. Switching countries
reruns the last submitted title, clears the price cap and result selection,
and removes incompatible stores. Unsubmitted edits stay separate.

The signed-in wishlist is loaded and saved through `/api/wishlist/items`.
Search is public. Wishlist writes use the session cookie and a CSRF token.
Saved prices and availability are stored snapshots, not live checks. The old
browser-local wishlist is not imported; add those listings again while signed in.

The backend [refresh and rollout settings](../bc-sowon-list/API.md#pricing-monitoring-and-rollout)
control price checks. Reload the wishlist to read a newly saved price. Pausing
refresh does not disable wishlist reads or require a frontend rebuild.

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

## Frontend organization

`src/routes/index.tsx` registers the home page. The store catalog calls
`useStores` to load the catalog into Redux after mount. The deal search
query and shared URL validation live in `src/features/wishlist`.

Group components by the part of the page they serve. Give each component
and feature page a folder matching its filename. For example:

```text
src/components/search/search-panel/
  search-panel.tsx
  search-panel.scss
```

Import custom styles from the component with `import "./search-panel.scss";`.
Skip the stylesheet if shared styles and Tailwind utilities are enough.
Keep global and shared rules in `src/styles.scss`, Sass values and mixins in
`src/styles/_theme.scss`, and Tailwind and the shadcn theme in `src/tailwind.css`.

Use relative imports inside a component folder. Import other components
directly, for example `import { Button } from "@/components/common/button/button";`.
The shadcn UI alias points to `src/components/common`. Move generated controls
into matching folders and update their imports rather than adding barrel files.

Import values and types explicitly from their defining modules. Use inline
`export const`, `export type`, and `export interface` declarations. Default
exports remain for framework entry points and configuration. React components
accept refs as props. Do not edit the generated `src/routeTree.gen.ts`.

## Tests and checks

Put tests beside the code they exercise, for example `button.test.tsx` or
`home-search.test.ts`. Tests that exercise multiple sections of the page live
in `src/features/wishlist/wishlist-page/`, split by workflow. Use `src/test/`
for shared fixtures, API mocks, the page renderer, and jsdom setup.

```sh
npm run typecheck
npm run lint
npm test
npm run build
```
