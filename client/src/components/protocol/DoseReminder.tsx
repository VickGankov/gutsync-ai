// Dose-day reminder: a bell in the dose card header that opens a small sheet, plus a one-time prompt to set it.
// One generic notification on days a dose is due by the person's schedule, skipped if already logged. It never names a compound.

import { useEffect, useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { trpc } from "@/lib/trpc";
import { installPlatform, isStandalone } from "@/lib/install";
import { registerThisDevice, supportsPush } from "@/lib/push";
import { DEFAULT_MEAL_TIMES } from "@shared/reminders";

const PROMPTED = "tp_dose_reminder_prompted";
const timeInput = "bg-background border border-border rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30";
const seen = () => { try { return localStorage.getItem(PROMPTED) === "1"; } catch { return true; } };
const markSeen = () => { try { localStorage.setItem(PROMPTED, "1"); } catch { /* private mode */ } };

export default function DoseReminder({ hasDoses }: { hasDoses: boolean }) {
  const utils = trpc.useUtils();
  const q = trpc.reminders.get.useQuery();
  const save = trpc.reminders.save.useMutation({ onSuccess: () => utils.reminders.get.invalidate() });
  const subscribe = trpc.reminders.subscribe.useMutation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [time, setTime] = useState("09:00");
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  const prefs = q.data?.prefs;
  const on = !!prefs?.doseReminders;
  useEffect(() => { if (prefs) setTime(prefs.doseReminderTime); }, [prefs?.doseReminderTime]);

  const iosNeedsInstall = installPlatform() === "ios" && !isStandalone();
  const blocked = typeof Notification !== "undefined" && Notification.permission === "denied";
  const note = iosNeedsInstall
    ? "On iPhone, add Triggerplate to your Home Screen first (Profile, Add to Home Screen), then open it from there to turn this on."
    : !supportsPush() ? "This browser can't show notifications. Try Chrome on Android, or the installed app on iPhone."
    : blocked ? "Notifications are blocked for this site. Allow them in your browser settings, then come back."
    : q.data && !q.data.available ? "Reminders aren't switched on for this server yet."
    : null;

  // Ask once, the first time there is a dose to remind about and nothing is set. Not when it can't work here.
  useEffect(() => {
    if (!hasDoses || !q.data || on || note || seen()) return;
    markSeen();
    setOpen(true);
  }, [hasDoses, q.data, on, note]);

  const persist = (next: { on: boolean; time: string }) => {
    const p = q.data!.prefs;
    return save.mutateAsync({ mealReminders: p.mealReminders, mealTimes: p.mealTimes.length ? p.mealTimes : DEFAULT_MEAL_TIMES, symptomCheckins: p.symptomCheckins, doseReminders: next.on, doseReminderTime: next.time, timeZone: tz });
  };

  const toggle = async (v: boolean) => {
    if (busy || !q.data) return;
    setBusy(true);
    try {
      if (v && (q.data.devices === 0 || !(await navigator.serviceWorker.ready.then(r => r.pushManager.getSubscription()).catch(() => null)))) {
        // Fresh: a leftover browser subscription the server no longer has would otherwise be reused and never deliver.
        const r = await registerThisDevice(q.data.publicKey, true);
        if (!r.ok) { toast.error(r.message); return; }
        await subscribe.mutateAsync(r.sub);
      }
      await persist({ on: v, time });
      toast.success(v ? "Dose-day reminder on" : "Dose-day reminder off");
    } catch (e: any) {
      toast.error(e?.message || "Couldn't save");
    } finally { setBusy(false); }
  };

  const changeTime = async (t: string) => {
    setTime(t);
    if (on && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) { try { await persist({ on, time: t }); } catch (e: any) { toast.error(e?.message || "Couldn't save"); } }
  };

  const close = () => { markSeen(); setOpen(false); };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={on ? "Dose-day reminder is on" : "Set a dose-day reminder"}
        className={`grid h-8 w-8 place-items-center rounded-full border transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "border-border/70 bg-background text-muted-foreground"}`}>
        {on ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
      </button>

      <Sheet open={open} onOpenChange={v => (v ? setOpen(true) : close())}>
        <SheetContent side="bottom" className="rounded-t-3xl px-5 pb-8 text-foreground">
          <SheetHeader className="px-0">
            <SheetTitle className="font-serif">Dose-day reminder</SheetTitle>
            <SheetDescription>One nudge on days a dose is due by your schedule. Skipped if you've already logged it. The notification never names what you take.</SheetDescription>
          </SheetHeader>
          {note && <p className="text-xs text-muted-foreground rounded-lg bg-muted/60 px-3 py-2">{note}</p>}
          <div className="flex items-center justify-between py-2">
            <p className="text-sm">Remind me on dose days</p>
            <Switch checked={on} disabled={!!note || busy || !q.data} onCheckedChange={toggle} aria-label="Dose-day reminder" />
          </div>
          {on && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground pb-2">
              At <input type="time" className={timeInput} value={time} aria-label="Reminder time" onChange={e => changeTime(e.target.value)} />
              <span className="text-[11px]">({tz})</span>
            </div>
          )}
          {!on && !note && <p className="text-[11px] text-muted-foreground pb-2">It follows the schedule on your dose card. Change that and the reminder follows.</p>}
          <Button variant={on ? "default" : "outline"} className="w-full rounded-xl" onClick={close}>{on ? "Done" : "Not now"}</Button>
        </SheetContent>
      </Sheet>
    </>
  );
}
