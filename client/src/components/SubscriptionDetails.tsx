import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
const when = (t: number) =>
  new Date(t).toLocaleString(undefined, {
    dateStyle: "long",
    timeStyle: "short",
  });

export default function SubscriptionDetails() {
  const utils = trpc.useUtils();
  const [confirm, setConfirm] = useState(false);
  const details = trpc.subscription.details.useQuery(undefined, {
    retry: 1,
    refetchOnWindowFocus: true,
  });
  const cancel = trpc.subscription.cancel.useMutation({
    onSuccess: () => {
      void utils.subscription.status.invalidate();
      void details.refetch();
    },
  });
  const b = details.data;
  if (cancel.data)
    return (
      <div role="status" className="space-y-2 mt-3 text-sm">
        <h3 className="font-semibold">Cancellation confirmed</h3>
        <p>
          Automatic renewal is off.{" "}
          {cancel.data.end && "Your access ends " + when(cancel.data.end) + "."}
        </p>
        <p>
          {cancel.data.sent
            ? "Confirmation sent to your account email."
            : "Email could not be sent. Your cancellation is confirmed. Save this screen for your records."}
        </p>
        <a href="/refunds" className="underline">
          How to request a refund
        </a>
      </div>
    );
  return (
    <div className="mt-3 space-y-2 text-sm">
      {b ? (
        <>
          <p className="font-medium">
            {b.founding
              ? "Founding Annual"
              : b.interval === "year"
                ? "Annual Premium"
                : "Monthly Premium"}
            {b.trial ? " · Trial" : ""}
          </p>
          <p>
            {b.rate ? b.rate + " / " + b.interval : "Rate unavailable"}
            {b.partner ? " · 20% off the first year" : ""}
          </p>
          {b.pastDue && (
            <p>
              Payment overdue. Check your outstanding balance in Manage billing.
            </p>
          )}
          <p>
            {!b.active
              ? "Subscription ended"
              : b.ending
                ? "Renewal off. Access ends "
                : b.trial
                  ? "Trial ends and billing starts "
                  : b.pastDue
                    ? "Current period ends "
                    : "Renews "}
            {b.active && (b.end ? when(b.end) : "— date unavailable")}
          </p>
          {b.upcoming && <p>Estimated next charge · {b.upcoming}</p>}
        </>
      ) : details.isLoading ? (
        <p>Checking your plan…</p>
      ) : (
        <p role="alert">
          Unable to verify the rate and renewal date.{" "}
          <button className="underline" onClick={() => details.refetch()}>
            Retry
          </button>
        </p>
      )}
      {(!b || (b.active && !b.ending)) &&
        (!confirm ? (
          <Button variant="outline" onClick={() => setConfirm(true)}>
            Cancel subscription
          </Button>
        ) : (
          <div
            className="space-y-2"
            role="group"
            aria-label="Confirm cancellation"
          >
            <p>
              Stop automatic renewal{b?.trial ? " before the first charge" : ""}
              ? You keep access until{" "}
              {b?.end ? when(b.end) : "the current period ends"}.{" "}
              {b?.founding ? "Your locked price ends with access." : ""}
            </p>
            <Button
              disabled={cancel.isPending}
              onClick={() => cancel.mutate({ confirm: true })}
            >
              Confirm cancellation
            </Button>
            <button
              className="block underline"
              onClick={() => setConfirm(false)}
            >
              Keep subscription
            </button>
            {cancel.isError && (
              <p role="alert">
                Cancellation could not be confirmed. Refresh or contact
                support@triggerplate.com.
              </p>
            )}
          </div>
        ))}
    </div>
  );
}
