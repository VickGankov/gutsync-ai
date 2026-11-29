import { useState } from "react";
import { readFiberPref, writeFiberPref, readTilePref, writeTilePref } from "@/components/TodayCard";

const ROWS = [
  { id: "protein", label: "Protein", read: () => readTilePref("protein"), write: (on: boolean) => writeTilePref("protein", on) },
  { id: "water", label: "Water", read: () => readTilePref("water"), write: (on: boolean) => writeTilePref("water", on) },
  { id: "fiber", label: "Fiber (estimate)", read: readFiberPref, write: writeFiberPref },
] as const;

export default function TodayCardPrefs() {
  const [state, setState] = useState<Record<string, boolean>>(() => Object.fromEntries(ROWS.map(r => [r.id, r.read()])));
  return (
    <div className="tc tc-warm rounded-2xl border shadow-sm p-5 mb-5">
      <p className="text-sm font-semibold">Today card</p>
      <p className="text-xs text-muted-foreground mb-3">Choose what shows on the Today card on Home. Meals and symptoms always show.</p>
      <div className="space-y-2">
        {ROWS.map(r => {
          const on = state[r.id];
          return (
            <div key={r.id} className="flex items-center justify-between">
              <span className="text-sm">{r.label}</span>
              <button
                type="button" role="switch" aria-checked={on} aria-label={`Show ${r.label} on the Today card`}
                onClick={() => { r.write(!on); setState(s => ({ ...s, [r.id]: !on })); }}
                className={`relative h-6 w-11 rounded-full border transition-colors ${on ? "bg-primary border-primary" : "bg-background border-border"}`}
              >
                <span className={`absolute top-0.5 h-4.5 w-4.5 rounded-full transition-all ${on ? "left-[22px] bg-primary-foreground" : "left-0.5 bg-[var(--action)]"}`} style={{ height: 18, width: 18 }} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
