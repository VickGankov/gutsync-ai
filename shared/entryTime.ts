/** null means server time. An incomplete local selection must never fall back to now. */
export function toLocalInput(ms: number) {
  const date = new Date(ms);
  return new Date(ms - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function previousDate(now: number) {
  const date = new Date(now);
  date.setDate(date.getDate() - 1);
  return toLocalInput(date.getTime()).slice(0, 10);
}

export function timeError(value: string | null, days: number, now = Date.now()) {
  if (value === null) return null;
  const ms = new Date(value).getTime();
  if (!Number.isFinite(ms) || toLocalInput(ms) !== value) return "Choose a valid date and time.";
  if (ms > now) return "Choose a time that has already passed.";
  if (ms < now - days * 86400000) return "Choose a time within the last " + days + " days.";
  return null;
}

export function timeLabel(value: string | null) {
  if (value === null) return "Now";
  if (!Number.isFinite(new Date(value).getTime())) return "Choose time";
  return new Date(value).toLocaleString(undefined, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  });
}
