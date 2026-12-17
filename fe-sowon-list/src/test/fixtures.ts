import type { Account } from "@/lib/auth-api";
import type { Deal } from "@/lib/deals-api";
import type { CatalogSnapshot } from "@/lib/store-catalog";
import type { WishlistItem } from "@/lib/wishlist-api";

export const account: Account = {
  email: "player@example.com",
  accountId: "123",
  signInMethod: "password",
};

export const stores: CatalogSnapshot = {
  regionalStores: [
    {
      id: "gog",
      name: "GOG",
      baseUrl: null,
      searchAvailable: true,
      markets: { US: "USD", PL: "PLN", ES: "EUR", JP: "JPY" },
    },
    {
      id: "steam",
      name: "Steam",
      baseUrl: "https://store.steampowered.com",
      searchAvailable: true,
      markets: { US: "USD", PL: "PLN", ES: "EUR", JP: "JPY" },
    },
  ],
  usOnlyStores: [
    { id: "cheapshark:125", name: "Epic Games", region: "US" },
    { id: "cheapshark:7", name: "GOG", region: "US" },
    { id: "cheapshark:1", name: "Steam", region: "US" },
  ],
  usCatalogStatus: "fresh",
};

export const deals: Deal[] = [
  {
    dealID: "first",
    gameID: "1",
    productId: "1",
    url: "https://www.cheapshark.com/redirect?dealID=first",
    title: "First game",
    storeID: "1",
    storeId: "cheapshark:1",
    region: "US",
    currency: "USD",
    salePrice: 10,
    normalPrice: 20,
    savings: 50,
    thumb: "/first.png",
    rating: "Positive",
  },
  {
    dealID: "second",
    gameID: "2",
    productId: "2",
    url: "https://www.cheapshark.com/redirect?dealID=second",
    title: "Second game",
    storeID: "7",
    storeId: "cheapshark:7",
    region: "US",
    currency: "USD",
    salePrice: 30,
    normalPrice: 40,
    savings: 25,
    thumb: "/second.png",
    rating: null,
  },
];

export const savedGame: WishlistItem = {
  storeId: "cheapshark:1",
  productId: "1",
  region: "US",
  title: "First game",
  storeName: "Steam",
  coverUrl: null,
  url: "https://www.cheapshark.com/redirect?dealID=first%3D",
  currency: "USD",
  currentPrice: 10,
  targetPrice: null,
  isAvailable: true,
  addedAt: "2026-12-13T19:00:00Z",
  lastCheckedAt: "2026-12-13T18:59:58Z",
};

export const savedResponse = (...items: WishlistItem[]) => Response.json({ items });
export const addResponse = () =>
  Response.json(
    {
      items: [
        {
          status: "added",
          storeId: savedGame.storeId,
          productId: savedGame.productId,
          region: savedGame.region,
          title: savedGame.title,
          currency: savedGame.currency,
          url: savedGame.url,
          currentPrice: savedGame.currentPrice,
          targetPrice: savedGame.targetPrice,
          addedAt: savedGame.addedAt,
        },
      ],
    },
    { status: 201 },
  );

export const storeResponse = ({ usCatalogStatus, ...catalog }: CatalogSnapshot) =>
  Response.json(catalog, {
    headers: usCatalogStatus ? { "CheapShark-Catalog-Status": usCatalogStatus } : {},
  });
