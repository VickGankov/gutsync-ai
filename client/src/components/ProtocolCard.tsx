// Dose log card (Progress page): log a dose, see what's next, and see side effects by day since a dose.
// Records what the user took and felt. It gives no dosing advice.

import InfoSheet from "@/components/InfoSheet";
import { TONE } from "@/lib/tones";
import { useEffect, useMemo, useRef, useState } from "react";
import { Syringe, Plus, Loader2, Zap, Pencil, Check, MoreHorizontal, CalendarClock, Info, CircleCheck } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Link } from "wouter";
import { toast } from "sonner";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip } from "recharts";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { getSymptomLabel } from "@/lib/store";
import {
  COMPOUND_PRESETS, SITES, SITE_LABEL, compoundKey, fmtMg, intervalsByCompound, isCompoundEnded, isSpaced, mgToMcg,
  sideEffectsByDay, siteReuseNote, siteUsage, statusByCompound, suggestSite, type Site,
} from "@shared/dose";
import { describeSchedule, scheduleStatus } from "@shared/doseSchedule";
import ScheduleEditor from "@/components/protocol/ScheduleEditor";
import ReconCalculator from "@/components/protocol/ReconCalculator";
import ProtocolPrivacy from "@/components/protocol/ProtocolPrivacy";
import Disclosure from "@/components/Disclosure";
import CompoundAbout from "@/components/protocol/CompoundAbout";
import DoseEditor from "@/components/protocol/DoseEditor";
import ProtocolChanges from "@/components/protocol/ProtocolChanges";
import VialTracker from "@/components/protocol/VialTracker";
import ReminderBell from "@/components/ReminderBell";
import { joinBlend, splitBlend } from "@shared/compoundInfo";

const inputCls =
  "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30";

/** yyyy-MM-ddTHH:mm in local time, for <input type="datetime-local"> */
const toLocalInput = (ms: number) => {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
};

const chip = (on: boolean) =>
  `px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
    on ? "bg-primary text-primary-foreground border-primary" : "bg-muted/60 text-muted-foreground border-transparent"
  }`;

export default function ProtocolCard() {
  const utils = trpc.useUtils();
  const doseQuery = trpc.dose.list.useQuery();
  const symptomsQuery = trpc.symptoms.list.useQuery({ limit: 1000 });
  const doses = doseQuery.data?.doses ?? [];
  const schedules = doseQuery.data?.schedules ?? [];
  const history = doseQuery.data?.history ?? [];
  const vials = doseQuery.data?.vials ?? [];
  const endedRows = doseQuery.data?.ended ?? [];
  const symptoms = symptomsQuery.data ?? [];

  const latest = doses[0];
  const [open, setOpen] = useState(false);
  const [compound, setCompound] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const [blendMode, setBlendMode] = useState(false);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [cardEditId, setCardEditId] = useState<number | null>(null);
  const [mg, setMg] = useState<string | null>(null);
  const [unit, setUnit] = useState<"mg" | "mcg">("mg");
  const [site, setSite] = useState<Site | "none" | null>(null);
  const [notes, setNotes] = useState("");
  const [when, setWhen] = useState("");
  const [editKey, setEditKey] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [aboutKey, setAboutKey] = useState<string | null>(null);
  const [endKey, setEndKey] = useState<string | null>(null);
  const [section, setSection] = useState<"vials" | "effects" | "history" | "calc" | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) formRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [open]);

  // Defaults come from the last dose: same compound and amount, next site in the rotation.
  const compoundValue = compound ?? latest?.compound ?? "Retatrutide";
  const blendParts = splitBlend(compoundValue);
  const isBlend = blendMode || blendParts.length > 1;
  const isPreset = !isBlend && (COMPOUND_PRESETS as readonly string[]).includes(compoundValue);
  const togglePart = (c: string) => {
    const cur = blendParts.filter(p => p !== "Other");
    const next = cur.includes(c) ? cur.filter(p => p !== c) : [...cur, c];
    setCompound(next.length ? joinBlend(next) : c);
  };
  const mgValue = mg ?? (latest ? String(unit === "mg" ? latest.doseMcg / 1000 : latest.doseMcg) : "");
  const usage = useMemo(() => siteUsage(doses, symptoms), [doses, symptoms]);
  const suggested = suggestSite(usage);
  // `site` is a chosen site, "none" when the person skips it, or null to follow the suggestion.
  const siteValue: Site | null = site === null ? suggested : site === "none" ? null : site;
  const reuseNote = siteValue ? siteReuseNote(usage, siteValue) : null;

  const refresh = () => { utils.dose.list.invalidate(); };
  const logDose = trpc.dose.log.useMutation({
    onSuccess: () => {
      refresh();
      setOpen(false); setMg(null); setSite(null); setNotes(""); setWhen(""); setBlendMode(false);
      toast.success("Dose logged");
    },
    onError: (e) => toast.error(e.message),
  });
  const quickLog = trpc.dose.log.useMutation({
    onSuccess: ({ id }, v) => {
      refresh(); setConfirmKey(null);
      toast.success(`${v.compound} logged`, { duration: 8000, action: { label: "Undo", onClick: () => deleteDose.mutate({ id }) } });
    },
    onError: (e) => toast.error(e.message),
  });
  const endCompound = trpc.dose.endCompound.useMutation({
    onSuccess: (_r, v) => { refresh(); setEndKey(null); toast.success(v.ended ? `${v.compound} marked finished` : `${v.compound} is active again`); },
    onError: (e) => toast.error(e.message),
  });
  const deleteDose = trpc.dose.delete.useMutation({ onSuccess: refresh, onError: (e) => toast.error(e.message) });

  const saveSchedule = trpc.dose.setSchedule.useMutation({
    onSuccess: () => { refresh(); setEditKey(null); toast.success("Schedule saved"); },
    onError: (e) => toast.error(e.message),
  });
  const tz = new Date().getTimezoneOffset();
  const intervals = useMemo(() => intervalsByCompound(doses, schedules), [doses, schedules]);
  const allStatuses = useMemo(() => statusByCompound(doses, intervals), [doses, intervals]);
  const endedAtByKey = useMemo(() => new Map(endedRows.map(e => [e.compoundKey, e.endedAt])), [endedRows]);
  const isEnded = (st: (typeof allStatuses)[number]) => isCompoundEnded(st.latest?.loggedAt, endedAtByKey.get(st.key));
  const statuses = useMemo(() => allStatuses.filter(st => !isEnded(st)), [allStatuses, endedAtByKey]);
  const finished = useMemo(() => allStatuses.filter(st => isEnded(st)), [allStatuses, endedAtByKey]);

  // The chart follows one compound at a time. Daily compounds have no meaningful "day after dose".
  const spaced = allStatuses.filter(x => isSpaced(x.interval));
  const focus = allStatuses.find(x => x.key === focusKey) ?? spaced[0] ?? allStatuses[0];
  const focusDoses = useMemo(() => (focus ? doses.filter(d => compoundKey(d.compound) === focus.key) : []), [doses, focus]);
  const effects = useMemo(() => sideEffectsByDay(focusDoses, symptoms, 7), [focusDoses, symptoms]);

  const submit = () => {
    const name = (isBlend ? joinBlend(blendParts) : isPreset ? compoundValue : other || compoundValue).trim();
    const amount = Number(mgValue);
    if (!name) return toast.error("Enter the compound name");
    if (!Number.isFinite(amount) || amount <= 0) return toast.error(`Enter the dose in ${unit}`);
    const at = when ? new Date(when).getTime() : undefined;
    logDose.mutate({ compound: name, doseMcg: unit === "mg" ? mgToMcg(amount) : Math.round(amount), ...(siteValue ? { site: siteValue } : {}), ...(notes.trim() ? { notes: notes.trim() } : {}), ...(at ? { loggedAt: at } : {}) });
  };

  const recentDose = (key: string) => doses.find(d => compoundKey(d.compound) === key && Date.now() - d.loggedAt < 12 * 3_600_000);
  const oneTap = (st: (typeof statuses)[number], confirmed = false) => {
    if (!confirmed && recentDose(st.key)) { setConfirmKey(st.key); return; }
    const l = st.latest!;
    quickLog.mutate({ compound: l.compound, doseMcg: l.doseMcg, ...(l.site && suggested ? { site: suggested } : {}) });
  };

  // "today", "yesterday", a weekday within the last week, else a short date.
  const lastDoseLabel = (at: number) => {
    const day = (t: number) => new Date(t).toLocaleDateString("en-CA");
    const diff = Math.round((new Date(`${day(Date.now())}T12:00:00`).getTime() - new Date(`${day(at)}T12:00:00`).getTime()) / 86400000);
    if (diff <= 0) return "today";
    if (diff === 1) return "yesterday";
    return new Date(at).toLocaleDateString(undefined, diff < 7 ? { weekday: "short" } : { month: "short", day: "numeric" });
  };
  const fmtDay = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { weekday: "long" });
  const planText = (ss: ReturnType<typeof scheduleStatus>) => {
    const next = ss.nextKey ? fmtDay(ss.nextKey) : "";
    if (ss.state === "due") return "Dose due today";
    if (ss.state === "done") return `Today's dose is logged. Next: ${next}`;
    if (ss.state === "overdue") return `Missed ${fmtDay(ss.missedKey!)}'s dose. Next: ${next}`;
    return `Rest day. Next dose ${next}`;
  };
  const dueText = (st: (typeof statuses)[number]) =>
    st.state === "due" ? "Next dose due today"
    : st.state === "overdue" ? `Next dose was due ${Math.abs(st.daysUntil)} day${Math.abs(st.daysUntil) === 1 ? "" : "s"} ago`
    : `Next dose in ${st.daysUntil} day${st.daysUntil === 1 ? "" : "s"}`;

  const chartData = [...focusDoses].reverse().slice(-12).map(d => ({
    label: new Date(d.loggedAt).toLocaleDateString(undefined, { month: "numeric", day: "numeric" }),
    mg: d.doseMcg / 1000,
  }));

  return (
    <section className="tc tc-protocol border rounded-2xl p-4 mb-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="tc-chip"><Syringe className="w-4 h-4" style={{ color: TONE.protocol.ink }} /></span>
          <h2 className="text-sm font-semibold">Dose log</h2>
          <InfoSheet topic="protocol" />
          <ReminderBell kind="dose" hasDoses={doses.length > 0} />
        </div>
        <Button size="sm" variant={open ? "outline" : "default"} className="h-8 rounded-xl gap-1" onClick={() => setOpen(v => !v)}>
          <Plus className="w-3.5 h-3.5" /> {open ? "Close" : "Log dose"}
        </Button>
      </div>

      {/* Log form */}
      {open && (
        <div ref={formRef} className="rounded-xl border border-border/60 p-3 mb-3 space-y-3 scroll-mt-20">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium mb-1.5">Compound</p>
            <div className="flex flex-wrap gap-1.5">
              {COMPOUND_PRESETS.map(c => (
                <button key={c} type="button" className={chip(isBlend ? blendParts.includes(c) : compoundValue === c)}
                  onClick={() => (isBlend ? togglePart(c) : setCompound(c))}>{c}</button>
              ))}
              <button type="button" className={chip(isBlend)} onClick={() => {
                if (isBlend) { setBlendMode(false); setCompound(blendParts[0] ?? null); }
                else { setBlendMode(true); setCompound(isPreset ? compoundValue : "Other"); }
              }}>Blend</button>
              <button type="button" className={chip(!isPreset && !isBlend)} onClick={() => { setBlendMode(false); setCompound(other || "Other"); }}>Other</button>
            </div>
            {isBlend && <p className="text-[11px] text-muted-foreground mt-1.5">Tap each part. Logged as {blendParts.length ? joinBlend(blendParts) : "…"}. Enter the total dose per injection.</p>}
            {!isPreset && !isBlend && (
              <input className={`${inputCls} mt-2`} placeholder="Name" value={other || (compoundValue === "Other" ? "" : compoundValue)}
                onChange={e => { setOther(e.target.value); setCompound(e.target.value || "Other"); }} />
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-muted-foreground">
              <span className="flex items-center justify-between">
                Dose
                <span className="flex gap-1">
                  {(["mg", "mcg"] as const).map(u => (
                    <button key={u} type="button" onClick={() => { setUnit(u); setMg(null); }}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${unit === u ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{u}</button>
                  ))}
                </span>
              </span>
              <input className={`${inputCls} mt-1`} type="number" inputMode="decimal" step={unit === "mg" ? "0.05" : "1"} min="0" value={mgValue} onChange={e => setMg(e.target.value)} placeholder={unit === "mg" ? "e.g. 1" : "e.g. 250"} />
            </label>
            <label className="text-xs text-muted-foreground">
              Time (blank = now)
              <input className={`${inputCls} mt-1`} type="datetime-local" max={toLocalInput(Date.now())} value={when} onChange={e => setWhen(e.target.value)} />
            </label>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium mb-1.5">Injection site {doses.some(d => d.site) && <span className="normal-case tracking-normal">(rested longest is selected)</span>}</p>
            <div className="grid grid-cols-2 gap-1.5">
              {usage.map(u => {
                const on = siteValue === u.site;
                return (
                  <button key={u.site} type="button" onClick={() => setSite(u.site)}
                    className={`rounded-xl border px-3 py-2 text-left transition-colors ${on ? "bg-primary text-primary-foreground border-primary" : "bg-muted/60 border-transparent"}`}>
                    <span className="flex items-center justify-between text-xs font-medium">
                      {SITE_LABEL[u.site]}
                      {u.reactions > 0 && <span title="A reaction was logged after a dose here" className="h-2 w-2 rounded-full" style={{ background: "oklch(0.7 0.15 25)" }} />}
                    </span>
                    <span className={`block text-[10px] ${on ? "opacity-80" : "text-muted-foreground"}`}>
                      {u.daysAgo === null ? "Not used yet" : u.daysAgo === 0 ? "Used today" : `${u.daysAgo} day${u.daysAgo === 1 ? "" : "s"} ago`}{u.count28 > 0 ? ` · ${u.count28}× in 28 d` : ""}
                    </span>
                  </button>
                );
              })}
            </div>
            <button type="button" className={`${chip(site === "none")} mt-1.5`} onClick={() => setSite(site === "none" ? null : "none")}>No site / not an injection</button>
            {reuseNote && <p className="text-[11px] text-muted-foreground mt-1.5">{reuseNote}</p>}
            {usage.some(u => u.reactions > 0) && <p className="text-[11px] text-muted-foreground mt-1">Red dot: a reaction was logged within 3 days of a dose here. If it persists, tell your doctor.</p>}
          </div>
          <input className={inputCls} placeholder="Note (optional): vial, batch, how it went" maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} />
          <Button className="w-full" onClick={submit} disabled={logDose.isPending}>
            {logDose.isPending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}Save dose
          </Button>
        </div>
      )}

      {/* Status, one row per compound */}
      {statuses.length > 0 ? (
        <div className="space-y-2 mb-3">
          {statuses.map(st => {
            const sched = st.interval.schedule;
            const plan = sched.kind !== "interval";
            const ss = plan ? scheduleStatus(sched, doses.filter(d => compoundKey(d.compound) === st.key).map(d => d.loggedAt), Date.now(), tz) : null;
            const overdue = ss ? ss.state === "overdue" : st.state === "overdue";
            const due = ss ? ss.state === "due" || ss.state === "overdue" : st.state === "due" || st.state === "overdue";
            const nextDay = ss?.nextKey ? fmtDay(ss.nextKey) : "";
            const chipText = ss
              ? ss.state === "due" ? "Due today" : ss.state === "done" ? "Done today" : ss.state === "overdue" ? "Overdue" : nextDay
              : st.state === "due" ? "Due today" : st.state === "overdue" ? "Overdue" : `In ${st.daysUntil} day${st.daysUntil === 1 ? "" : "s"}`;
            const chipTone = overdue ? "bg-coral/15 text-coral" : due ? "bg-primary text-primary-foreground" : ss?.state === "done" ? "bg-muted text-muted-foreground" : "bg-muted text-foreground";
            return (
            <div key={st.key} className="rounded-2xl border border-border/70 bg-card px-4 pt-3.5 pb-1.5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-lg leading-tight truncate">{st.name}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${chipTone}`}>{chipText}</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" aria-label={`${st.name} options`} className="grid h-8 w-8 place-items-center rounded-full border border-border/70 text-muted-foreground hover:bg-muted/60"><MoreHorizontal className="h-4 w-4" /></button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-52">
                      <DropdownMenuItem onSelect={() => setCardEditId(cardEditId === st.latest!.id ? null : st.latest!.id)}><Pencil className="h-4 w-4" />Edit last dose</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setEditKey(editKey === st.key ? null : st.key)}><CalendarClock className="h-4 w-4" />Change schedule</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => oneTap(st, true)}><Plus className="h-4 w-4" />Log another {fmtMg(st.latest!.doseMcg)}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setAboutKey(aboutKey === st.key ? null : st.key)}><Info className="h-4 w-4" />About {st.name}</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onSelect={() => setEndKey(st.key)}><CircleCheck className="h-4 w-4" />Finished with this vial</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{fmtMg(st.latest!.doseMcg)} · {describeSchedule(sched)} · last {lastDoseLabel(st.latest!.loggedAt)}</p>
              {editKey === st.key && (
                <ScheduleEditor current={sched} saving={saveSchedule.isPending} onCancel={() => setEditKey(null)}
                  onSave={s2 => saveSchedule.mutate({ compound: st.name, schedule: s2 })} />
              )}
              {(() => {
                const l = st.latest!;
                const recent = recentDose(st.key);
                const hrs = recent ? Math.max(1, Math.round((Date.now() - recent.loggedAt) / 3_600_000)) : 0;
                const busy = quickLog.isPending;
                const today = new Date(l.loggedAt).toDateString() === new Date().toDateString();
                const clock = new Date(l.loggedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
                const full = cardEditId === l.id ? doses.find(d => d.id === l.id) : undefined;
                if (full) return <div className="mt-3"><DoseEditor dose={full} onClose={() => setCardEditId(null)} /></div>;
                if (confirmKey === st.key && recent) return (
                  <div className="mt-3 rounded-xl bg-background px-3 py-2">
                    <p className="text-xs">A dose was logged {hrs} hour{hrs === 1 ? "" : "s"} ago. Log another?</p>
                    <div className="mt-1.5 flex gap-2">
                      <Button size="sm" className="h-8 rounded-xl" disabled={busy} onClick={() => oneTap(st, true)}>Log again</Button>
                      <Button size="sm" variant="outline" className="h-8 rounded-xl" onClick={() => setConfirmKey(null)}>Cancel</Button>
                    </div>
                  </div>
                );
                // Logged today: a calm confirmation instead of a button, with Edit and a deliberate "log another".
                if (today) return (
                  <div className="mt-3 flex items-center gap-2 rounded-xl border px-3 py-2.5" style={{ background: "color-mix(in oklab, var(--tone-lime) 20%, var(--card))", borderColor: "color-mix(in oklab, var(--tone-lime) 50%, var(--border))" }}>
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: "color-mix(in oklab, var(--tone-lime) 55%, transparent)", color: "oklch(0.36 0.09 125)" }}><Check className="h-3.5 w-3.5" /></span>
                    <span className="min-w-0 flex-1 text-sm"><span className="font-medium">Logged {clock}</span><span className="text-muted-foreground"> · {fmtMg(l.doseMcg)}{l.site ? ` · ${SITE_LABEL[l.site as Site] ?? l.site}` : ""}</span></span>
                    <button type="button" onClick={() => setCardEditId(l.id)} className="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_oklab,var(--action)_35%,var(--border))] bg-card px-2.5 py-1 text-xs font-semibold text-[var(--action)] shadow-sm"><Pencil className="h-3 w-3" />Edit</button>
                  </div>
                );
                return (
                  <Button size="sm" variant={due ? "default" : "outline"} className="mt-3 h-10 w-full rounded-xl gap-1.5" disabled={busy} onClick={() => oneTap(st)}>
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                    {due ? `Log ${fmtMg(l.doseMcg)}` : `Log early · ${fmtMg(l.doseMcg)}`}
                  </Button>
                );
              })()}
              {endKey === st.key && (
                <div className="mt-3 rounded-xl bg-background px-3 py-3">
                  <p className="text-sm font-medium">Finished with {st.name}?</p>
                  <p className="mt-1 text-xs text-muted-foreground leading-snug">It moves out of your active list and stops dose reminders. Your history stays. Log a new dose any time to bring it back.</p>
                  <div className="mt-2.5 flex gap-2">
                    <Button size="sm" className="h-8 rounded-xl" disabled={endCompound.isPending} onClick={() => endCompound.mutate({ compound: st.name, ended: true })}>Mark finished</Button>
                    <Button size="sm" variant="outline" className="h-8 rounded-xl" onClick={() => setEndKey(null)}>Cancel</Button>
                  </div>
                </div>
              )}
              {aboutKey === st.key && <CompoundAbout name={st.latest!.compound} defaultOpen />}
              <Disclosure title="Details" hint={`Day ${ss ? ss.dayNumber : st.dayNumber}`} className="mt-2 border-t border-border/40">
                <p className={`text-xs ${overdue ? "text-coral font-medium" : "text-foreground"}`}>{ss ? planText(ss) : dueText(st)}</p>
                {ss && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                    <span className="rounded-full bg-background px-2 py-0.5">{ss.streak} scheduled dose{ss.streak === 1 ? "" : "s"} in a row</span>
                    {ss.expected28 > 0 && <span className="rounded-full bg-background px-2 py-0.5">{ss.taken28} of {ss.expected28} taken (28 days)</span>}
                  </div>
                )}
              </Disclosure>
            </div>
            );
          })}
        </div>
      ) : (
        !open && <p className="text-sm text-muted-foreground mb-3">{finished.length ? "Everything is marked finished. Log a dose to start again." : "No doses yet. Log one to see your day count, sites and side effects."}</p>
      )}

      {/* One section at a time, so the card never shows everything at once */}
      {latest && (
        <div className="border-t border-border/50 pt-3">
          <div className="flex flex-wrap gap-1.5">
            {([["vials", "Vials"], ["effects", "Side effects"], ["history", "History"], ["calc", "Calculator"]] as const).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={section === k} className={chip(section === k)} onClick={() => setSection(section === k ? null : k)}>{label}</button>
            ))}
          </div>
        </div>
      )}
      {latest && section === "vials" && <div className="mt-3"><VialTracker vials={vials} doses={doses} defaultCompound={latest.compound} /></div>}
      {section === "calc" && <div className="mt-3"><ReconCalculator bare /></div>}

      {/* Side effects */}
      {latest && focus && section === "effects" && (
        <div className="mt-3">
          <p className="text-xs font-semibold mb-2">Side effects by day after a dose</p>
          {allStatuses.length > 1 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {allStatuses.map(st => (
                <button key={st.key} type="button" className={chip(focus.key === st.key)} onClick={() => setFocusKey(st.key)}>{st.name}</button>
              ))}
            </div>
          )}
          {!isSpaced(focus.interval) ? (
            <p className="text-xs text-muted-foreground">{focus.name} is taken daily, so a day-after chart wouldn't show anything. It needs doses 2 or more days apart.</p>
          ) : effects.total >= 3 ? (
            <>
              <div className="h-28">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={effects.chart} margin={{ top: 4, right: 4, left: -28, bottom: 0 }}>
                    <XAxis dataKey="day" tickFormatter={(d: number) => `D${d + 1}`} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v: number, _n: string, p: { payload?: { avgSeverity: number } }) => [`${v} logged${v ? ` · avg ${p.payload?.avgSeverity}/5` : ""}`, "Symptoms"]} labelFormatter={(d: number) => `Day ${d + 1} after dose`} />
                    <Bar dataKey="count" fill="oklch(0.7 0.12 25)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {effects.peaks.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {effects.peaks.slice(0, 4).map(p => (
                    <span key={p.type} className="text-[11px] px-2 py-1 rounded-full bg-muted text-foreground">
                      {getSymptomLabel(p.type)} peaks day {p.peakDay + 1} · {p.n}×
                    </span>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">Log a few symptoms after your doses and the pattern shows up here.</p>
          )}
          <ProtocolChanges focusKey={focus.key} focusName={focus.name} doses={focusDoses} symptoms={symptoms} history={history} spaced={isSpaced(focus.interval)} />
          <Link href="/log?tab=symptoms" className="mt-3 inline-block text-xs text-primary font-medium">Log how you feel →</Link>
        </div>
      )}

      {/* Dose history */}
      {doses.length > 0 && section === "history" && (
        <div className="mt-3">
        {chartData.length >= 2 && (
        <div className="h-24 mb-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 4, right: 4, left: -28, bottom: 0 }}>
              <XAxis dataKey="label" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip formatter={(v: number) => [`${v} mg`, "Dose"]} />
              <Bar dataKey="mg" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

          <div className="space-y-0.5">
          {doses.slice(0, 20).map(d => editId === d.id ? (
            <DoseEditor key={d.id} dose={d} onClose={() => setEditId(null)} />
          ) : (
            <button key={d.id} type="button" onClick={() => setEditId(d.id)} aria-label={`Edit ${d.compound} dose`}
              className="w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 -mx-2 text-left text-xs hover:bg-muted/60">
              <span className="min-w-0">
                <span className="text-foreground font-medium">{fmtMg(d.doseMcg)}</span> {d.compound}
                <span className="block text-[11px] text-muted-foreground">
                  {new Date(d.loggedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  {d.site && ` · ${SITE_LABEL[d.site as Site] ?? d.site}`}
                  {d.notes && ` · ${d.notes}`}
                </span>
              </span>
              <Pencil className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
            </button>
          ))}
          </div>
        </div>
      )}

      {finished.length > 0 && (
        <Disclosure title="Finished" hint={String(finished.length)} className="mt-2 border-t border-border/50">
          <div className="space-y-2">
            {finished.map(st => (
              <div key={st.key} className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-card px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{st.name}</p>
                  <p className="text-[11px] text-muted-foreground">Finished {new Date(endedAtByKey.get(st.key)!).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {doses.filter(d => compoundKey(d.compound) === st.key).length} doses</p>
                </div>
                <Button size="sm" variant="outline" className="h-8 rounded-xl" disabled={endCompound.isPending} onClick={() => endCompound.mutate({ compound: st.name, ended: false })}>Restart</Button>
              </div>
            ))}
          </div>
        </Disclosure>
      )}

      <ProtocolPrivacy hasData={doses.length > 0} expanded={doses.length === 0} />
      <p className="text-[10px] text-muted-foreground mt-3 leading-snug">A personal log, not medical advice. Tell your doctor what you take; seek care for severe or persistent vomiting or abdominal pain.</p>
    </section>
  );
}
