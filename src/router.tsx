import { createRouter } from "@tanstack/react-router";
import { createVerticeQueryClient } from "./lib/apiErrorHandler";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  let navigateToLogin: ((redirect: string | undefined) => void) | null = null;

  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = createVerticeQueryClient({
    onUnauthorized: ({ redirect }) => {
      if (navigateToLogin) {
        navigateToLogin(redirect);
        return;
      }
      if (typeof window !== "undefined") {
        const params = new URLSearchParams();
        if (redirect) params.set("redirect", redirect);
        params.set("reason", "session_expired");
        window.location.assign(`/login?${params.toString()}`);
      }
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  navigateToLogin = (redirect) => {
    void router.navigate({
      to: "/login",
      search: {
        ...(redirect ? { redirect } : {}),
        reason: "session_expired",
      },
      replace: true,
    });
  };

  return router;
};
