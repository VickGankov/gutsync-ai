// "When did it start?" for a symptom. Defaults to now; "Earlier" reveals a date and time picker.

import { useState } from "react";
import { ONSET_MAX_AGE_DAYS } from "@shared/onset";

const toLocalInput = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** value: a datetime-local string, or null for "now". */
export default function OnsetField({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const [open, setOpen] = useState(value !== null);
  const now = Date.now();
  const chip = (on: boolean) =>
    `px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${on ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border"}`;
  return (
    <div className="mb-3">
      <div className="flex items-center justify-between gap-3">
      <p className="text-sm font-medium">When did it start?</p>
      <div className="flex gap-2">
        <button type="button" className={chip(!open)} onClick={() => { setOpen(false); onChange(null); }}>Now</button>
        <button type="button" className={chip(open)} onClick={() => { setOpen(true); if (value === null) onChange(toLocalInput(now - 3_600_000)); }}>Earlier</button>
      </div>
      </div>
      {open && (
        <input
          type="datetime-local"
          aria-label="Symptom start time"
          className="mt-2 w-full h-11 rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
          value={value ?? toLocalInput(now - 3_600_000)}
          max={toLocalInput(now)}
          min={toLocalInput(now - ONSET_MAX_AGE_DAYS * 86_400_000)}
          onChange={e => onChange(e.target.value || null)}
        />
      )}
    </div>
  );
}

/** A datetime-local string to epoch ms, or undefined for "now". */
export const onsetToMs = (v: string | null): number | undefined => (v ? new Date(v).getTime() : undefined);
export { toLocalInput };
