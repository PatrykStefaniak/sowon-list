# Sowon List frontend

The UI from `../template` is copied here with its existing styling and behavior:
game searches across stores, price and discount filters, and a localStorage wishlist
with target prices and discounts. Project-specific integration is deferred.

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
npx tsc --noEmit
```

The existing template uses TanStack Start server functions to call CheapShark
with a descriptive User-Agent. Run the app through its Vite/TanStack runtime;
it is not a static Vite SPA. Searches and the store list require internet access.
Wishlist data uses the browser's `sowon-wishlist` localStorage key.

App styling is in `src/styles/sowon.scss`; shared component styles and theme
tokens are in `src/styles.css`. The original `../template` folder is unchanged.
