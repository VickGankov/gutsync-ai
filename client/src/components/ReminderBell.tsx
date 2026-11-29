// A small bell that opens a sheet for one group of notifications.
//   kind="dose":  dose-day reminder (Protocol card). Also asks once, the first time there is a dose and nothing is set.
//   kind="meals": meal reminders and symptom check-ins (Log page).
// Notifications never name what was eaten or taken.

import { useEffect, useState } from "react";
import { Bell, BellRing, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { trpc } from "@/lib/trpc";
import { installPlatform, isStandalone } from "@/lib/install";
import { registerThisDevice, supportsPush } from "@/lib/push";
import { DEFAULT_MEAL_TIMES, MAX_MEAL_TIMES, normalizeTimes } from "@shared/reminders";

const PROMPTED = "tp_dose_reminder_prompted";
const timeInput = "bg-background border border-border rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30";
const seen = () => { try { return localStorage.getItem(PROMPTED) === "1"; } catch { return true; } };
const markSeen = () => { try { localStorage.setItem(PROMPTED, "1"); } catch { /* private mode */ } };
const TZ = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export default function ReminderBell({ kind, hasDoses = false }: { kind: "dose" | "meals"; hasDoses?: boolean }) {
  const utils = trpc.useUtils();
  const q = trpc.reminders.get.useQuery();
  const save = trpc.reminders.save.useMutation({ onSuccess: () => utils.reminders.get.invalidate() });
  const subscribe = trpc.reminders.subscribe.useMutation();
  const test = trpc.reminders.test.useMutation();

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [thisDevice, setThisDevice] = useState(false);
  const [mealTimes, setMealTimes] = useState<string[]>(DEFAULT_MEAL_TIMES);
  const [doseTime, setDoseTime] = useState("09:00");

  const prefs = q.data?.prefs;
  const meal = !!prefs?.mealReminders, check = !!prefs?.symptomCheckins, dose = !!prefs?.doseReminders;
  const on = kind === "dose" ? dose : meal || check;

  useEffect(() => { if (prefs) { setMealTimes(prefs.mealTimes); setDoseTime(prefs.doseReminderTime); } }, [prefs?.mealTimes.join(), prefs?.doseReminderTime]);
  useEffect(() => {
    if (!supportsPush()) return;
    navigator.serviceWorker.ready.then(r => r.pushManager.getSubscription()).then(s => setThisDevice(!!s)).catch(() => {});
  }, []);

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
    if (kind !== "dose" || !hasDoses || !q.data || dose || note || seen()) return;
    markSeen();
    setOpen(true);
  }, [kind, hasDoses, q.data, dose, note]);

  // Keep the time zone current if you travel.
  useEffect(() => {
    if (prefs && (prefs.mealReminders || prefs.symptomCheckins || prefs.doseReminders) && prefs.timeZone !== TZ()) persist({});
  }, [prefs?.timeZone]);

  /** Save one change on top of the stored prefs, so the other group's settings are never touched. */
  const persist = async (change: Partial<{ mealReminders: boolean; mealTimes: string[]; symptomCheckins: boolean; doseReminders: boolean; doseReminderTime: string }>) => {
    const p = q.data!.prefs;
    try {
      await save.mutateAsync({
        mealReminders: p.mealReminders, mealTimes: p.mealTimes.length ? p.mealTimes : DEFAULT_MEAL_TIMES, symptomCheckins: p.symptomCheckins,
        doseReminders: p.doseReminders, doseReminderTime: p.doseReminderTime, ...change, timeZone: TZ(),
      });
      return true;
    } catch (e: any) { toast.error(e?.message || "Couldn't save"); return false; }
  };

  /** Ask permission and register this device. `fresh` replaces a stale browser subscription the server no longer has. */
  const ensureDevice = async (fresh = false): Promise<boolean> => {
    if (!q.data?.available) { toast.error("Reminders aren't set up on the server yet."); return false; }
    const r = await registerThisDevice(q.data.publicKey, fresh);
    if (!r.ok) { toast.error(r.message); return false; }
    try { await subscribe.mutateAsync(r.sub); setThisDevice(true); utils.reminders.get.invalidate(); return true; }
    catch { toast.error("Couldn't turn on notifications on this device."); return false; }
  };

  const toggle = async (change: Parameters<typeof persist>[0], turningOn: boolean) => {
    if (busy || !q.data) return;
    setBusy(true);
    try {
      if (turningOn && (!thisDevice || q.data.devices === 0) && !(await ensureDevice(thisDevice))) return;
      await persist(change);
    } finally { setBusy(false); }
  };

  const changeMealTimes = async (raw: string[]) => {
    setMealTimes(raw);
    const clean = normalizeTimes(raw);
    if (clean.length === 0 || clean.length !== raw.length) return; // wait until the list is valid and unique
    if (meal) await persist({ mealTimes: clean });
  };
  const changeDoseTime = async (t: string) => {
    setDoseTime(t);
    if (dose && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) await persist({ doseReminderTime: t });
  };

  const sendTest = async () => {
    try {
      let r = await test.mutateAsync(undefined);
      if (r.delivered === 0 && q.data?.available && supportsPush()) {
        // Registered but nothing arrived, or not registered at all: replace this device's subscription and try once more.
        if (!(await ensureDevice(true))) return;
        r = await test.mutateAsync({ resubscribed: true });
      }
      if (r.delivered > 0) toast.success("Sent. It should arrive in a few seconds.");
      else toast.error("The push service didn't accept it. Check that notifications are allowed for this site, then try again.");
    } catch (e: any) { toast.error(e?.message || "Couldn't send"); }
  };

  const close = () => { if (kind === "dose") markSeen(); setOpen(false); };
  const disabled = !!note || busy || !q.data;
  const tz = TZ();

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        aria-label={`${kind === "dose" ? "Dose-day reminder" : "Meal and symptom reminders"} ${on ? "on" : "off"}`}
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "border-border/70 bg-background text-muted-foreground"}`}>
        {on ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
      </button>

      <Sheet open={open} onOpenChange={v => (v ? setOpen(true) : close())}>
        <SheetContent side="bottom" className="rounded-t-3xl px-5 pb-8 text-foreground max-h-[90dvh] overflow-y-auto">
          <SheetHeader className="px-0">
            <SheetTitle className="font-serif">{kind === "dose" ? "Dose-day reminder" : "Meal reminders"}</SheetTitle>
            <SheetDescription>
              {kind === "dose"
                ? "One nudge on days a dose is due by your schedule. Skipped if you've already logged it. The notification never names what you take."
                : "A nudge at your times, and a check-in after bigger meals. Skipped if you've already logged. Notifications never include what you ate."}
            </SheetDescription>
          </SheetHeader>
          {note && <p className="text-xs text-muted-foreground rounded-lg bg-muted/60 px-3 py-2">{note}</p>}

          {kind === "dose" ? (
            <>
              <div className="flex items-center justify-between py-2">
                <p className="text-sm">Remind me on dose days</p>
                <Switch checked={dose} disabled={disabled} onCheckedChange={v => toggle({ doseReminders: v }, v)} aria-label="Dose-day reminder" />
              </div>
              {dose && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground pb-2">
                  At <input type="time" className={timeInput} value={doseTime} aria-label="Reminder time" onChange={e => changeDoseTime(e.target.value)} />
                  <span className="text-[11px]">({tz})</span>
                </div>
              )}
              {!dose && !note && <p className="text-[11px] text-muted-foreground pb-2">It follows the schedule on your dose card. Change that and the reminder follows.</p>}
            </>
          ) : (
            <div className="space-y-3 py-1">
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-sm pr-3">Remind me to log meals</p>
                  <Switch checked={meal} disabled={disabled} onCheckedChange={v => toggle({ mealReminders: v }, v)} aria-label="Meal reminders" />
                </div>
                {meal && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    {mealTimes.map((t, i) => (
                      <span key={i} className="inline-flex items-center gap-1">
                        <input type="time" className={timeInput} value={t} aria-label={`Reminder time ${i + 1}`} onChange={e => changeMealTimes(mealTimes.map((x, j) => (j === i ? e.target.value : x)))} />
                        {mealTimes.length > 1 && (
                          <button type="button" aria-label="Remove time" className="p-1 text-muted-foreground" onClick={() => changeMealTimes(mealTimes.filter((_, j) => j !== i))}><X className="w-3.5 h-3.5" /></button>
                        )}
                      </span>
                    ))}
                    {mealTimes.length < MAX_MEAL_TIMES && (
                      <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-primary px-1 py-1.5" onClick={() => changeMealTimes([...mealTimes, mealTimes.includes("15:00") ? "20:00" : "15:00"])}>
                        <Plus className="w-3.5 h-3.5" /> Add time
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between">
                <div className="pr-3">
                  <p className="text-sm">Symptom check-ins</p>
                  <p className="text-[11px] text-muted-foreground">2 to 4 hours after a moderate or high meal. Quiet 10pm to 7am.</p>
                </div>
                <Switch checked={check} disabled={disabled} onCheckedChange={v => toggle({ symptomCheckins: v }, v)} aria-label="Symptom check-ins" />
              </div>
            </div>
          )}

          {on && thisDevice && !note && (
            <button type="button" onClick={sendTest} disabled={test.isPending} className="mt-1 mb-3 text-xs font-semibold text-primary disabled:opacity-60 underline decoration-primary/30 underline-offset-4">
              {test.isPending ? "Sending..." : "Send a test notification"}
            </button>
          )}
          {kind === "meals" && on && <p className="text-[11px] text-muted-foreground pb-3">Times follow your phone's time zone ({tz}).</p>}
          <Button variant={on ? "default" : "outline"} className="w-full rounded-xl" onClick={close}>{on ? "Done" : "Not now"}</Button>
        </SheetContent>
      </Sheet>
    </>
  );
}
