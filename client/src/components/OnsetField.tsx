import { ONSET_MAX_AGE_DAYS } from "@shared/onset";
import { previousDate, timeError, timeLabel, toLocalInput } from "@shared/entryTime";

const pad = (n: number) => String(n).padStart(2, "0");
const control = "mt-1 h-11 w-full min-w-0 rounded-xl border bg-background px-2 text-base text-foreground";
const chip = (on: boolean) => "min-h-11 px-3 rounded-full border text-sm font-medium " +
  (on ? "bg-primary text-primary-foreground border-primary" : "bg-background text-foreground");

type Props = {
  value: string | null;
  onChange: (value: string | null) => void;
  meal?: boolean;
};

export default function OnsetField({ value, onChange, meal = false }: Props) {
  const now = Date.now();
  const today = toLocalInput(now).slice(0, 10);
  const yesterday = previousDate(now);
  const days = meal ? 30 : ONSET_MAX_AGE_DAYS;
  const error = timeError(value, days, now);
  // The first hour must be chosen deliberately. Minutes start at :00, not the device minute.
  const [date, time] = (value ?? (today + "T:00")).split("T");
  const [hour, minute] = time.split(":");
  const dateOnly = (day: string) => onChange(day + "T" + (day === date ? time : ":00"));
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-semibold">{meal ? "When did you eat?" : "When did it start?"}</legend>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" aria-pressed={value === null} className={chip(value === null)} onClick={() => onChange(null)}>Now</button>
        <button type="button" aria-pressed={value !== null && date === today} className={chip(value !== null && date === today)} onClick={() => dateOnly(today)}>Today</button>
        <button type="button" aria-pressed={date === yesterday} className={chip(date === yesterday)} onClick={() => dateOnly(yesterday)}>Yesterday</button>
        <button type="button" aria-pressed={value !== null && date !== yesterday && date !== today}
          className={chip(value !== null && date !== yesterday && date !== today)} onClick={() => dateOnly("")}>Other date</button>
      </div>
      {value !== null && (
        <>
          <label className="block text-xs text-muted-foreground">Date
            <input type="date" value={date} className={control} max={today}
              min={toLocalInput(now - days * 86400000).slice(0, 10)} onChange={e => dateOnly(e.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="min-w-0 text-xs text-muted-foreground">Hour
              <select className={control} value={hour} onChange={e => onChange(date + "T" + e.target.value + ":" + minute)}>
                <option value="">Choose hour</option>
                {Array.from({ length: 24 }, (_, i) => <option key={i} value={pad(i)}>{i % 12 || 12} {i < 12 ? "AM" : "PM"}</option>)}
              </select>
            </label>
            <label className="min-w-0 text-xs text-muted-foreground">Minutes
              <select className={control} value={minute} onChange={e => onChange(date + "T" + hour + ":" + e.target.value)}>
                {Array.from({ length: 60 }, (_, i) => <option key={i} value={pad(i)}>{pad(i)}</option>)}
              </select>
            </label>
          </div>
          <p aria-live="polite" className="text-sm font-medium">
            {!date ? "Choose a date" : !hour ? "Choose an hour" : error ?? timeLabel(value)}
          </p>
        </>
      )}
    </fieldset>
  );
}
