import { createFileRoute } from "@tanstack/react-router";
import { validateHomeSearch } from "@/features/wishlist/home-search";
import { WishlistPage } from "@/features/wishlist/wishlist-page/wishlist-page";

export const Route = createFileRoute("/")({
  validateSearch: validateHomeSearch,
  component: WishlistPage,
});
