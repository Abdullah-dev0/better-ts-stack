import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";

import type { SocialProvider } from "./auth-schema";

const API_URL = process.env.API_URL ?? "http://localhost:3001";

// What Better Auth's get-session endpoint returns for a signed-in user
export interface Session {
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    image?: string | null;
  };
  session: { expiresAt: string };
}

// The session of the current request. Better Auth runs in the api, so the
// cookie is sent there
export const getSession = createServerFn({ method: "GET" }).handler(
  async (): Promise<Session | null> => {
    const response = await fetch(`${API_URL}/api/auth/get-session`, {
      headers: { cookie: getRequestHeaders().get("cookie") ?? "" },
    });
    // Signed out is a 200 with null, so any other status is a failure, which
    // must not look like a signed-out visitor
    if (!response.ok) {
      throw new Error(`Session check failed with status ${response.status}`);
    }
    return (await response.json()) as Session | null;
  }
);

// The providers whose keys are set in the api's .env, listed in AUTH_PROVIDERS
// (for example "github,google"); read on the server, where the environment
// variables are
export const getSocialProviders = createServerFn({ method: "GET" }).handler(
  () =>
    (process.env.AUTH_PROVIDERS ?? "")
      .split(",")
      .map((name) => name.trim())
      .filter((name): name is SocialProvider =>
        ["github", "google"].includes(name)
      )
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
