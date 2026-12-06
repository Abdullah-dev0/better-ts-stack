import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";

import { auth, socialProviders } from "./auth";

export const getSession = createServerFn({ method: "GET" }).handler(async () => {
  const session = await auth.api.getSession({
    headers: getRequestHeaders(),
  });

  return session;
});

// GitHub and Google, when their keys are set; read on the server, where the
// environment variables are
export const getSocialProviders = createServerFn({ method: "GET" }).handler(
  () => socialProviders
);

// The session and the providers as queries in the router's QueryClient, so
// route guards read them from the cache instead of calling the server on every
// navigation and link hover. Signing in or out removes the cached session
export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: () => getSession(),
});

export const socialProvidersQuery = queryOptions({
  queryKey: ["social-providers"],
  queryFn: () => getSocialProviders(),
  // Read from the server's environment, so they change only on a restart
  staleTime: Infinity,
});
