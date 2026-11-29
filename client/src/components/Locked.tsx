// Paywall lock for a feature: the content stays visible but greyed and blurred, with a clean "Upgrade to unlock"
// cover on top. Only free users see it, and only once the paywall is on. Tapping the button opens the upgrade sheet.

import { useState } from "react";
import { Lock } from "lucide-react";
import { trpc } from "@/lib/trpc";
import Paywall from "@/components/Paywall";

/** True for free users while the paywall is switched on. */
export function usePaywallLocked() {
  const status = trpc.subscription.status.useQuery(undefined, { retry: false });
  const d = status.data;
  return { locked: !!d && d.plan === "free" && d.paywallEnabled, billingOn: !!d?.billingEnabled };
}

interface Props {
  children: React.ReactNode;
  /** When false the children render untouched. Defaults to "free user with the paywall on". */
  active?: boolean;
  title?: string;
  sub?: string;
  /** One-row cover for short cards. */
  compact?: boolean;
  className?: string;
}

export default function Locked({ children, active = true, title = "Upgrade to unlock", sub, compact = false, className = "" }: Props) {
  const { locked, billingOn } = usePaywallLocked();
  const [open, setOpen] = useState(false);
  if (!locked || !active) return <>{children}</>;
  return (
    <div className={`relative ${className}`}>
      <div aria-hidden inert className="pointer-events-none select-none opacity-70 blur-[2.5px] saturate-50">{children}</div>
      <div className={`absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-background/70 backdrop-blur-[1px] ${compact ? "gap-3 px-4" : "flex-col gap-2 px-6 text-center"}`}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-card shadow-sm">
          <Lock className="h-4 w-4 text-[var(--action)]" />
        </span>
        <div className={compact ? "min-w-0 flex-1" : ""}>
          <p className="text-sm font-semibold leading-tight">{title}</p>
          {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
        </div>
        {billingOn && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="shrink-0 rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground active:scale-95 transition-transform"
          >
            Upgrade
          </button>
        )}
      </div>
      <Paywall isOpen={open} onClose={() => setOpen(false)} />
    </div>
  );
}
