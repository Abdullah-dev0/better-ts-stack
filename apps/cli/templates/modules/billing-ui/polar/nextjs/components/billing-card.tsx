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

// The product the button buys: paste its ID from the Polar dashboard
const PRODUCT_ID: string = "";

export function BillingCard() {
  // null until Polar has answered
  const [isSubscribed, setIsSubscribed] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    // Polar creates the customer at the first checkout, so an error here
    // usually means the user has not bought anything yet
    authClient.customer
      .state()
      .then(({ data }) => {
        setIsSubscribed(Boolean(data?.active_subscriptions.length));
      })
      .catch(() => setError("Could not load your subscription"));
  }, []);

  // Both calls send the browser to a page hosted by Polar
  function open(call: () => Promise<{ error: { message?: string } | null }>) {
    setError(null);
    startTransition(async () => {
      const { error } = await call();
      if (error) setError(error.message ?? "Polar refused the request");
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
            onClick={() => open(() => authClient.customer.portal())}
          >
            Manage billing
          </Button>
        ) : (
          <Button
            disabled={isPending || PRODUCT_ID === "" || isSubscribed === null}
            onClick={() =>
              open(() =>
                authClient.checkout({ products: [PRODUCT_ID] })
              )
            }
          >
            Upgrade
          </Button>
        )}
        {PRODUCT_ID === "" ? (
          <p className="text-sm text-muted-foreground">
            Set PRODUCT_ID in components/billing-card.tsx to turn on upgrades.
          </p>
        ) : null}
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}
