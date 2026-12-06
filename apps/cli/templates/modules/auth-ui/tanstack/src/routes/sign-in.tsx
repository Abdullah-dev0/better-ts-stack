import { createFileRoute, redirect } from "@tanstack/react-router";

import { SignInForm } from "~/components/auth/sign-in-form";
import { Badge } from "~/components/ui/badge";
import { sessionQuery, socialProvidersQuery } from "~/lib/auth-functions";

export const Route = createFileRoute("/sign-in")({
  beforeLoad: async ({ context }) => {
    // Two independent lookups, made at the same time
    const [session, providers] = await Promise.all([
      context.queryClient.fetchQuery(sessionQuery),
      context.queryClient.fetchQuery(socialProvidersQuery),
    ]);

    if (session) {
      throw redirect({ to: "/dashboard" });
    }

    return { providers };
  },
  component: SignInPage,
});

function SignInPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-muted p-6 md:p-10">
      <div className="grid w-full max-w-5xl items-center gap-12 lg:grid-cols-[0.9fr_1.1fr]">
        <section className="hidden flex-col gap-5 lg:flex">
          <Badge variant="outline">Better Auth</Badge>
          <h1 className="text-4xl font-semibold tracking-tight">
            Welcome back.
          </h1>
          <p className="max-w-md text-base leading-7 text-muted-foreground">
            This generated starter includes protected routes, session-aware page
            guards, and reusable auth form primitives you can extend from here.
          </p>
        </section>
        <SignInForm
          providers={Route.useRouteContext({ select: (ctx) => ctx.providers })}
        />
      </div>
    </main>
  );
}
