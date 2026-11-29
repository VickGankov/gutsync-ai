// What changed in a protocol and what the user's own log shows before and after: dose changes, schedule changes,
// side-effect counts by dose level, vial tracking, and dose-day reminders.
// Pure and client/server safe. It counts what was logged and gives no dosing advice; a pattern is not proof of cause.

import { DAY_MS, NEGATIVE_SYMPTOMS, compoundKey, dayAfterDose, fmtMg, type DoseRow, type SymptomRow } from "./dose";
import { scheduleStatus, type Schedule } from "./doseSchedule";
import { doseStatus } from "./dose";

export interface ScheduleHistoryRow { compoundKey: string; label: string; description: string; effectiveAt: number }
export interface ChangeEvent { at: number; compoundKey: string; label: string; kind: "dose" | "schedule"; text: string }

/** Dose-size changes (from the logged doses) and schedule changes (from the saved history), newest first. */
export function protocolChanges(doses: DoseRow[], history: ScheduleHistoryRow[] = []): ChangeEvent[] {
  const out: ChangeEvent[] = [];
  const by = new Map<string, DoseRow[]>();
  for (const d of doses) by.set(compoundKey(d.compound), [...(by.get(compoundKey(d.compound)) ?? []), d]);
  by.forEach((list, key) => {
    const sorted = [...list].sort((a, b) => a.loggedAt - b.loggedAt);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].doseMcg !== sorted[i - 1].doseMcg) {
        out.push({ at: sorted[i].loggedAt, compoundKey: key, label: sorted[i].compound, kind: "dose", text: `${fmtMg(sorted[i - 1].doseMcg)} to ${fmtMg(sorted[i].doseMcg)}` });
      }
    }
  });
  for (const h of history) out.push({ at: h.effectiveAt, compoundKey: h.compoundKey, label: h.label, kind: "schedule", text: `Schedule: ${h.description}` });
  return out.sort((a, b) => b.at - a.at);
}

export interface WindowStats { days: number; symptoms: number; perWeek: number; avgSeverity: number }
export interface BeforeAfter { before: WindowStats; after: WindowStats; types: { type: string; before: number; after: number }[] }

const MIN_AFTER_DAYS = 7;

function windowStats(symptoms: SymptomRow[], from: number, to: number): WindowStats {
  const days = Math.max(0, (to - from) / DAY_MS);
  const hit = symptoms.filter(s => NEGATIVE_SYMPTOMS.has(s.type) && s.loggedAt >= from && s.loggedAt < to);
  return {
    days: Math.round(days * 10) / 10,
    symptoms: hit.length,
    perWeek: days > 0 ? Math.round((hit.length / days) * 7 * 10) / 10 : 0,
    avgSeverity: hit.length ? Math.round((hit.reduce((a, s) => a + s.severity, 0) / hit.length) * 10) / 10 : 0,
  };
}

/**
 * Negative symptoms logged in equal windows before and after a change (up to `windowDays` each).
 * Null until at least a week has passed since the change. Symptoms are not tied to one compound.
 */
export function compareAroundChange(symptoms: SymptomRow[], changeAt: number, now: number = Date.now(), windowDays = 28): BeforeAfter | null {
  const afterDays = Math.min(windowDays, (now - changeAt) / DAY_MS);
  if (afterDays < MIN_AFTER_DAYS) return null;
  const span = afterDays * DAY_MS;
  const before = windowStats(symptoms, changeAt - span, changeAt);
  const after = windowStats(symptoms, changeAt, changeAt + span);
  const types = new Map<string, { before: number; after: number }>();
  for (const s of symptoms) {
    if (!NEGATIVE_SYMPTOMS.has(s.type)) continue;
    const inBefore = s.loggedAt >= changeAt - span && s.loggedAt < changeAt;
    const inAfter = s.loggedAt >= changeAt && s.loggedAt < changeAt + span;
    if (!inBefore && !inAfter) continue;
    const t = types.get(s.type) ?? { before: 0, after: 0 };
    if (inBefore) t.before++; else t.after++;
    types.set(s.type, t);
  }
  const list = Array.from(types.entries()).map(([type, v]) => ({ type, ...v })).sort((a, b) => (b.before + b.after) - (a.before + a.after)).slice(0, 4);
  return { before, after, types: list };
}

export interface LevelRow { doseMcg: number; doses: number; symptoms: number; perDose: number; avgSeverity: number }

/**
 * Per dose size: how many negative symptoms were logged in the 3 days after each dose of that size.
 * Only doses at least 3 days old count, so a fresh dose isn't undercounted. Null with fewer than two sizes
 * that each have two or more doses.
 */
export function sideEffectsByDoseLevel(compoundDoses: DoseRow[], symptoms: SymptomRow[], now: number = Date.now(), windowDays = 3): LevelRow[] | null {
  const eligible = compoundDoses.filter(d => now - d.loggedAt >= windowDays * DAY_MS);
  const rows = new Map<number, { doses: number; symptoms: number; sev: number }>();
  for (const d of eligible) rows.set(d.doseMcg, { ...(rows.get(d.doseMcg) ?? { doses: 0, symptoms: 0, sev: 0 }), doses: (rows.get(d.doseMcg)?.doses ?? 0) + 1 });
  for (const s of symptoms) {
    if (!NEGATIVE_SYMPTOMS.has(s.type)) continue;
    const hit = dayAfterDose(compoundDoses, s.loggedAt, windowDays);
    if (!hit || now - hit.dose.loggedAt < windowDays * DAY_MS) continue;
    const r = rows.get(hit.dose.doseMcg);
    if (!r) continue;
    r.symptoms++; r.sev += s.severity;
  }
  const out: LevelRow[] = Array.from(rows.entries())
    .filter(([, r]) => r.doses >= 2)
    .map(([doseMcg, r]) => ({ doseMcg, doses: r.doses, symptoms: r.symptoms, perDose: Math.round((r.symptoms / r.doses) * 10) / 10, avgSeverity: r.symptoms ? Math.round((r.sev / r.symptoms) * 10) / 10 : 0 }))
    .sort((a, b) => a.doseMcg - b.doseMcg);
  return out.length >= 2 ? out : null;
}

// ─── Vials ───

export interface VialRow { id: number; compound: string; totalMcg: number; mixedAt: number; beyondUseDays: number; label: string | null; finishedAt: number | null }
export type VialState = "ok" | "low" | "empty" | "expiring" | "expired";

/**
 * Remaining amount, assuming every dose of this compound logged since the vial was mixed came from it.
 * `dosesLeft` is how many more doses of the latest size fit in what is left.
 */
export function vialStatus(v: VialRow, doses: DoseRow[], now: number = Date.now()) {
  const mine = doses.filter(d => compoundKey(d.compound) === compoundKey(v.compound) && d.loggedAt >= v.mixedAt && d.loggedAt <= now);
  const used = mine.reduce((a, d) => a + d.doseMcg, 0);
  const remainingMcg = Math.max(0, v.totalMcg - used);
  const latest = [...mine].sort((a, b) => b.loggedAt - a.loggedAt)[0];
  const dosesLeft = latest ? Math.floor(remainingMcg / latest.doseMcg) : null;
  const expiresAt = v.mixedAt + v.beyondUseDays * DAY_MS;
  const daysToExpiry = Math.ceil((expiresAt - now) / DAY_MS);
  const state: VialState = daysToExpiry <= 0 ? "expired" : remainingMcg <= 0 || dosesLeft === 0 ? "empty" : daysToExpiry <= 3 ? "expiring" : dosesLeft !== null && dosesLeft <= 2 ? "low" : "ok";
  return { usedMcg: used, remainingMcg, dosesLeft, expiresAt, daysToExpiry, state, dosesTaken: mine.length };
}

// ─── Dose-day reminders ───

/** Minutes west of UTC for a time zone at a moment (same sign as Date#getTimezoneOffset). */
export function tzOffsetMinutes(ms: number, local: { date: string; minutes: number }): number {
  const localAsUtc = Date.parse(`${local.date}T00:00:00Z`) + local.minutes * 60_000;
  return Math.round((ms - localAsUtc) / 60_000 / 15) * 15;
}

/** Is a dose expected today and not yet logged? One compound's schedule and dose times. */
export function doseExpectedToday(schedule: Schedule, doses: DoseRow[], now: number, tzOffsetMin: number): boolean {
  if (doses.length === 0) return false;
  const latest = Math.max(...doses.map(d => d.loggedAt));
  if (now - latest < 12 * 3_600_000) return false;
  if (schedule.kind === "interval") {
    const st = doseStatus(doses, schedule.days, now);
    return st.state === "due" || (st.state === "overdue" && st.daysUntil >= -1);
  }
  return scheduleStatus(schedule, doses.map(d => d.loggedAt), now, tzOffsetMin).state === "due";
}
