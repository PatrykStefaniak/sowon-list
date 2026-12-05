import { createFileRoute } from "@tanstack/react-router";
import { WishlistPage } from "@/features/wishlist/wishlist-page";
import { storesQuery } from "@/features/wishlist/wishlist-queries";

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.query({ ...storesQuery, staleTime: "static" }),
  component: WishlistPage,
});
