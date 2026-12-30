// Upgrade and billing on the profile page. Hidden until payments are switched on server-side.

import { useEffect, useState } from "react";
import { Link } from "wouter";
import { ChevronRight, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import Paywall from "@/components/Paywall";
import { PRICES } from "@shared/plans";
import { track } from "@/lib/analytics";

export default function BillingCard() {
  const utils = trpc.useUtils();
  const status = trpc.subscription.status.useQuery(undefined, { retry: false });
  const [open, setOpen] = useState(false);
  const portal = trpc.subscription.portal.useMutation({
    onSuccess: ({ url }) => { window.location.href = url; },
    onError: e => toast.error(e.message),
  });

  // Back from Stripe: the webhook may land a moment after the redirect, so check a few times.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("upgraded") !== "1") return;
    window.history.replaceState(null, "", window.location.pathname);
    track("checkout_complete");
    toast.success("Thanks! Activating Premium…");
    let tries = 0;
    const t = setInterval(async () => {
      tries++;
      await utils.subscription.status.invalidate();
      if (tries >= 6) clearInterval(t);
    }, 2500);
    return () => clearInterval(t);
  }, [utils]);

  const d = status.data;
  if (!d) return null;
  const detail = (
    <Link href="/billing" className="flex items-center justify-between text-xs text-muted-foreground bg-card border border-border/50 rounded-2xl px-5 py-3 mb-5">
      <span>Plan, billing and scans today{d.dailyLimit !== null ? `: ${d.todayScans} / ${d.dailyLimit}` : ""}</span>
      <ChevronRight className="w-4 h-4" />
    </Link>
  );
  if (!d.billingEnabled || d.isFounder || d.isTester) return detail;

  if (d.isPremium) {
    return (
      <>
      <div className="tc tc-volt border  rounded-2xl p-5 mb-5 flex items-center gap-3">
        <Sparkles className="w-5 h-5 text-primary shrink-0" />
        <div className="flex-1">
          <p className="text-sm font-semibold">Premium</p>
          <p className="text-xs text-muted-foreground">Weekly reviews, food challenges and reports.</p>
        </div>
        {d.canManageBilling && (
          <button onClick={() => portal.mutate()} disabled={portal.isPending} className="text-xs font-semibold text-primary bg-primary/10 px-3 py-1.5 rounded-full">
            Manage
          </button>
        )}
      </div>
      {detail}
    </>
    );
  }
  return (
    <>
      <div className="tc tc-volt border  rounded-2xl p-5 mb-5 flex items-center gap-3">
        <Sparkles className="w-5 h-5 text-primary shrink-0" />
        <div className="flex-1">
          <p className="text-sm font-semibold">Go Premium</p>
          <p className="text-xs text-muted-foreground">Weekly reviews and guided food challenges. ${PRICES.month}/month or ${PRICES.year}/year.</p>
        </div>
        <button onClick={() => setOpen(true)} className="text-xs font-semibold text-primary-foreground bg-primary px-3 py-1.5 rounded-full">
          Upgrade
        </button>
      </div>
      {detail}
      <Paywall isOpen={open} onClose={() => setOpen(false)} />
    </>
  );
}
