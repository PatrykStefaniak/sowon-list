import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getCurrentAccount, type Account } from "@/lib/auth-api";

export const sessionKey = ["current-account"] as const;

export const useSession = () => {
  const session = useQuery({
    queryKey: sessionKey,
    queryFn: ({ signal }) => getCurrentAccount(signal),
    retry: false,
  });

  return {
    account: session.isError ? undefined : session.data,
    retry: session.isError && !session.isFetching ? () => void session.refetch() : undefined,
  };
};

export const useSessionActions = () => {
  const queryClient = useQueryClient();

  return {
    setAccount: async (account: Account | null) => {
      await queryClient.cancelQueries({ queryKey: sessionKey });
      queryClient.setQueryData(sessionKey, account);
    },
    refreshSession: () => void queryClient.resetQueries({ queryKey: sessionKey }),
  };
};
