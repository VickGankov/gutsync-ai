// A quiet, one-line mention of Premium next to a feature that needs it. Shown only to free users, only once
// the paywall and payments are switched on, and never as a popup: tapping it opens the same upgrade sheet.

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { trpc } from "@/lib/trpc";
import Paywall from "@/components/Paywall";

export function useShowPremiumHint() {
  const status = trpc.subscription.status.useQuery(undefined, { retry: false });
  const d = status.data;
  return !!d && d.plan === "free" && d.paywallEnabled && d.billingEnabled;
}

export default function PremiumHint({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const show = useShowPremiumHint();
  const [open, setOpen] = useState(false);
  if (!show) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1.5 text-[11px] text-[var(--action)] ${className}`}
      >
        <Sparkles className="h-3 w-3 shrink-0" />
        <span className="underline underline-offset-2 decoration-[color-mix(in_oklab,var(--action)_40%,transparent)]">{children}</span>
      </button>
      <Paywall isOpen={open} onClose={() => setOpen(false)} />
    </>
  );
}
