"use client";

import { useEffect, useState, useTransition } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { authClient } from "@/lib/auth-client";

// The plan the button buys: add a plan with this name to `plans` in auth.ts
const PLAN = "pro";

export function BillingCard() {
  // null until Stripe has answered
  const [isSubscribed, setIsSubscribed] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    // Without an answer the card stays unknown, so a subscriber is never
    // shown the free plan and an Upgrade button
    const fail = (message = "Could not load your subscription") =>
      setError(message);
    authClient.subscription
      .list()
      .then(({ data, error }) => {
        if (error) return fail(error.message);
        setIsSubscribed(
          data.some((s) => s.status === "active" || s.status === "trialing")
        );
      })
      .catch(() => fail());
  }, []);

  // Both calls send the browser to a page hosted by Stripe
  function open(call: () => Promise<{ error: { message?: string } | null }>) {
    setError(null);
    startTransition(async () => {
      const { error } = await call();
      if (error) setError(error.message ?? "Stripe refused the request");
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Billing</CardTitle>
        <CardDescription>
          {isSubscribed === null
            ? error
              ? "Your subscription could not be checked."
              : "Checking your subscription"
            : isSubscribed
              ? "Your subscription is active."
              : "You are on the free plan."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {isSubscribed ? (
          <Button
            variant="outline"
            disabled={isPending}
            onClick={() => open(() => authClient.subscription.billingPortal({ returnUrl: "/dashboard" }))}
          >
            Manage billing
          </Button>
        ) : (
          <Button
            disabled={isPending || isSubscribed === null}
            onClick={() =>
              open(() =>
                authClient.subscription.upgrade({
        plan: PLAN,
        successUrl: "/dashboard",
        cancelUrl: "/dashboard",
      })
              )
            }
          >
            Upgrade
          </Button>
        )}
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}
