import { createFileRoute } from "@tanstack/react-router";
import { validateHomeSearch } from "@/features/wishlist/home-search";
import { WishlistPage } from "@/features/wishlist/wishlist-page";
import { storesQuery } from "@/features/wishlist/wishlist-queries";

export const Route = createFileRoute("/")({
  validateSearch: validateHomeSearch,
  loader: ({ context }) => context.queryClient.query({ ...storesQuery, staleTime: "static" }),
  component: WishlistPage,
});
