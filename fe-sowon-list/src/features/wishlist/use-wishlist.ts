import { useEffect, useRef, useState } from "react";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { sessionKey } from "@/hooks/use-session";
import type { Account } from "@/lib/auth-api";
import { wishlistListingId } from "@/lib/wishlist";
import {
  addWishlistItems,
  deleteWishlistItem,
  getWishlistItems,
  updateWishlistTarget,
  WishlistRequestError,
  type WishlistAddOffer,
  type WishlistItem,
  type WishlistListingKey,
} from "@/lib/wishlist-api";

const wishlistKey = (accountId: string | undefined) => ["wishlist-items", accountId] as const;
const isUnauthorized = (error: unknown) =>
  error instanceof WishlistRequestError && error.status === 401;

type PendingWrite = { accountId: string; controller: AbortController };

export const useWishlist = (accountId: string | undefined) => {
  const client = useQueryClient();
  const key = wishlistKey(accountId);
  const query = useQuery({
    queryKey: key,
    queryFn: accountId ? ({ signal }) => getWishlistItems(signal) : skipToken,
    retry: false,
    gcTime: 0,
    // Let the session check run first when another tab may have changed the account.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const activeWrite = useRef<PendingWrite | null>(null);
  const [pendingAccount, setPendingAccount] = useState<string>();
  const previousAccount = useRef(accountId);

  useEffect(() => {
    const previous = previousAccount.current;
    previousAccount.current = accountId;
    if (!previous || previous === accountId) return;
    client.removeQueries({ queryKey: wishlistKey(previous), exact: true });
    if (activeWrite.current?.accountId === previous) {
      activeWrite.current.controller.abort();
      activeWrite.current = null;
      setPendingAccount(undefined);
    }
  }, [accountId, client]);

  useEffect(() => () => activeWrite.current?.controller.abort(), []);

  useEffect(() => {
    if (isUnauthorized(query.error)) void client.invalidateQueries({ queryKey: sessionKey });
  }, [client, query.error]);

  const runWrite = async <T>(
    request: (signal: AbortSignal) => Promise<T>,
    apply: (result: T) => void | Promise<void>,
  ) => {
    if (!accountId || activeWrite.current || !query.isSuccess || query.isFetching) return false;
    const controller = new AbortController();
    const isCurrent = () => {
      const session = client.getQueryState<Account | null>(sessionKey);
      return (
        !controller.signal.aborted &&
        session?.status === "success" &&
        session.data?.accountId === accountId
      );
    };
    if (!isCurrent()) return false;

    activeWrite.current = { accountId, controller };
    setPendingAccount(accountId);
    try {
      const result = await request(controller.signal);
      if (!isCurrent()) return false;
      await client.cancelQueries({ queryKey: key, exact: true });
      if (!isCurrent()) return false;
      await apply(result);
      return isCurrent();
    } catch (error) {
      if (!isCurrent()) return false;
      if (
        isUnauthorized(error) ||
        (error instanceof WishlistRequestError && error.status === 403)
      ) {
        void client.invalidateQueries({ queryKey: sessionKey });
      }
      throw error;
    } finally {
      if (activeWrite.current?.controller === controller) {
        activeWrite.current = null;
        if (!controller.signal.aborted) setPendingAccount(undefined);
      }
    }
  };

  const add = (
    offers: WishlistAddOffer[],
    onSaved: (items: Awaited<ReturnType<typeof addWishlistItems>>) => void,
  ) =>
    runWrite(
      (signal) => addWishlistItems(offers, signal),
      (saved) => {
        onSaved(saved);
        // POST returns a subset with fewer fields. Only GET can reload the full list.
        return client.invalidateQueries({ queryKey: key, exact: true });
      },
    );

  const update = (item: WishlistListingKey, targetPrice: number | null) =>
    runWrite(
      async (signal) => {
        try {
          return await updateWishlistTarget(item, targetPrice, signal);
        } catch (error) {
          if (!signal.aborted && error instanceof WishlistRequestError && error.status === 404) {
            void client.invalidateQueries({ queryKey: key, exact: true });
          }
          throw error;
        }
      },
      (updated) => {
        client.setQueryData<WishlistItem[]>(key, (items) =>
          items?.map((row) =>
            wishlistListingId(row) === wishlistListingId(updated) ? updated : row,
          ),
        );
      },
    );

  const remove = (item: WishlistListingKey) =>
    runWrite(
      (signal) => deleteWishlistItem(item, signal),
      () => {
        client.setQueryData<WishlistItem[]>(key, (items) =>
          items?.filter((row) => wishlistListingId(row) !== wishlistListingId(item)),
        );
      },
    );

  const busy = pendingAccount !== undefined && pendingAccount === accountId;
  return {
    items: isUnauthorized(query.error) ? undefined : query.data,
    error: query.error,
    loading: query.isFetching,
    busy,
    canWrite: query.isSuccess && !query.isFetching && !busy,
    reload: () => void query.refetch(),
    add,
    update,
    remove,
  };
};

export type WishlistState = ReturnType<typeof useWishlist>;
