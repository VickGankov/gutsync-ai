// When a symptom started. Comparisons look at the hours after a meal, so the start time (not when
// it was typed in) is what the diary stores. New entries default to now.

export const ONSET_MAX_AGE_DAYS = 90;
const DAY = 86_400_000;
/** Allow a little clock drift so "now" never fails on a phone that is a minute ahead. */
const FUTURE_SLACK_MS = 5 * 60_000;

/** Returns an error message, or null when the start time is usable. */
export function checkOnset(ms: number, now: number): string | null {
  if (!Number.isFinite(ms)) return "Enter a valid date and time";
  if (ms > now + FUTURE_SLACK_MS) return "The start time can't be in the future";
  if (ms < now - ONSET_MAX_AGE_DAYS * DAY) return `The start time can't be more than ${ONSET_MAX_AGE_DAYS} days ago`;
  return null;
}
