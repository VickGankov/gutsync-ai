// Calories on the Nutrition tab: today against a target the person sets, the macro split, the last week,
// and (Premium) what the calorie data says about their symptoms. Everything is an estimate and says so.

import { useState } from "react";
import { Link } from "wouter";
import { Flame, Lock, Lightbulb } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { TONE, tint } from "@/lib/tones";
import { macroSplit, CALORIE_TARGET_MAX, CALORIE_TARGET_MIN } from "@shared/calories";

interface Day { date: string; kcal: number; carbsG: number; fatG: number; macroProteinG: number; calTracked: boolean }
interface Props {
  days: Day[];
  proteinTargetG: number;
  waterTargetMl: number;
  calorieTarget: number | null;
  tzOffsetMinutes: number;
}

const fmt = (n: number) => n.toLocaleString("en-US");
const WEEKDAY = ["S", "M", "T", "W", "T", "F", "S"];

export default function CaloriesCard({ days, proteinTargetG, waterTargetMl, calorieTarget, tzOffsetMinutes }: Props) {
  const utils = trpc.useUtils();
  const color = TONE.fiber.ink;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const setProfile = trpc.fitness.setProfile.useMutation({
    onSuccess: () => { utils.fitness.summary.invalidate(); setEditing(false); },
    onError: (e) => toast.error(e.message),
  });
  const insights = trpc.fitness.calorieInsights.useQuery({ tzOffsetMinutes }, { retry: false });

  const today = days[days.length - 1];
  const week = days.slice(-7);
  const tracked = week.filter(d => d.calTracked);
  const avg = tracked.length ? Math.round(tracked.reduce((s, d) => s + d.kcal, 0) / tracked.length) : 0;
  const split = today?.calTracked ? macroSplit({ proteinG: today.macroProteinG, carbsG: today.carbsG, fatG: today.fatG }) : null;
  const max = Math.max(calorieTarget ?? 0, ...week.map(d => d.kcal), 1);

  const save = (value: number | null) => setProfile.mutate({ proteinTargetG, waterTargetMl, calorieTarget: value });
  const submit = () => {
    const n = Math.round(Number(draft));
    if (!Number.isFinite(n) || n < CALORIE_TARGET_MIN || n > CALORIE_TARGET_MAX) return toast.error(`Pick a number from ${fmt(CALORIE_TARGET_MIN)} to ${fmt(CALORIE_TARGET_MAX)}`);
    save(n);
  };

  const premiumLocked = insights.error?.message?.startsWith("PREMIUM_REQUIRED");

  return (
    <section className="rounded-2xl border p-4 mb-4" style={{ background: tint(color, 8), borderColor: tint(color, 26) }}>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg" style={{ background: tint(color, 18) }}><Flame className="h-4 w-4" style={{ color }} /></span>
          <h2 className="text-sm font-semibold">Calories today</h2>
        </div>
        <span className="text-sm font-semibold">
          {today?.calTracked ? fmt(today.kcal) : "0"}
          {calorieTarget ? <span className="font-normal text-muted-foreground"> / {fmt(calorieTarget)} kcal</span> : <span className="font-normal text-muted-foreground"> kcal</span>}
        </span>
      </div>

      {calorieTarget ? (
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${Math.min(100, ((today?.kcal ?? 0) / calorieTarget) * 100)}%`, background: color }} /></div>
      ) : null}

      {split ? (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {([["Protein", today.macroProteinG, split.protein], ["Carbs", today.carbsG, split.carbs], ["Fat", today.fatG, split.fat]] as const).map(([label, g, pct]) => (
            <div key={label} className="rounded-xl bg-background/60 px-2.5 py-2">
              <p className="text-[11px] text-muted-foreground">{label}</p>
              <p className="text-sm font-medium">{g} g <span className="text-[11px] font-normal text-muted-foreground">· {pct}%</span></p>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">Scan or log a meal and its calories show up here.</p>
      )}
      <p className="mt-2 text-[11px] text-muted-foreground">Estimated from your meals. Photo and text estimates can be off by 20 to 30%, so watch the trend more than any single meal.</p>

      {tracked.length >= 2 && (
        <div className="mt-4">
          <p className="mb-1 text-[11px] font-medium tracking-wide text-muted-foreground">LAST 7 DAYS · AVG {fmt(avg)} KCAL</p>
          <div className="relative flex h-20 items-end gap-1.5">
            {calorieTarget ? <span className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-muted-foreground/50" style={{ bottom: `${(calorieTarget / max) * 100}%` }} /> : null}
            {week.map((d, i) => (
              <div key={d.date} className="flex-1 rounded-t-md" style={{ height: `${Math.max(d.calTracked ? 4 : 0, (d.kcal / max) * 100)}%`, background: i === week.length - 1 ? color : tint(color, 40) }} title={`${d.date}: ${fmt(d.kcal)} kcal`} />
            ))}
          </div>
          <div className="mt-1 flex gap-1.5">{week.map(d => <span key={d.date} className="flex-1 text-center text-[10px] text-muted-foreground">{WEEKDAY[new Date(`${d.date}T12:00:00`).getDay()]}</span>)}</div>
        </div>
      )}

      <div className="mt-3 border-t border-border/50 pt-3">
        {editing ? (
          <div className="flex gap-2">
            <input className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" type="number" inputMode="numeric" placeholder="Daily calories" value={draft} onChange={e => setDraft(e.target.value)} autoFocus />
            <Button size="sm" onClick={submit} disabled={setProfile.isPending}>Save</Button>
            <Button size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        ) : (
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">{calorieTarget ? "Your target" : "No target set. Totals still count."}</span>
            <span className="flex gap-3">
              <button type="button" className="font-medium underline underline-offset-2" onClick={() => { setDraft(calorieTarget ? String(calorieTarget) : ""); setEditing(true); }}>{calorieTarget ? "Change" : "Set a target"}</button>
              {calorieTarget ? <button type="button" className="text-muted-foreground underline underline-offset-2" onClick={() => save(null)}>Remove</button> : null}
            </span>
          </div>
        )}
      </div>

      <div className="mt-3 border-t border-border/50 pt-3">
        <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold"><Lightbulb className="h-3.5 w-3.5" style={{ color }} />What your calories say about your gut</p>
        {premiumLocked ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="h-3 w-3" />Big-dinner and late-eating patterns are part of Premium. <Link href="/billing" className="font-medium text-primary underline underline-offset-2">See Premium</Link></p>
        ) : insights.isLoading ? null : (insights.data?.length ?? 0) === 0 ? (
          <p className="text-xs text-muted-foreground">Patterns show up after about a week of meals with symptoms logged. Nothing to report yet.</p>
        ) : (
          <>
            <ul className="space-y-1.5">{insights.data!.map(i => <li key={i.id} className="text-xs leading-snug">{i.text}</li>)}</ul>
            <p className="mt-2 text-[11px] text-muted-foreground">These are patterns in your own logs, not proof of cause.</p>
          </>
        )}
      </div>
    </section>
  );
}
