// A symptom the preset list does not cover. Stored as type other_symptom (how bad) or
// other_positive (how much) plus the name the person typed.

export const CUSTOM_LABEL_MIN = 2;
export const CUSTOM_LABEL_MAX = 40;

export function isCustomSymptomType(type: string): boolean {
  return type === "other_symptom" || type === "other_positive";
}

/** Trim, drop control characters, collapse spaces. Null when it is not a usable name. */
export function cleanCustomLabel(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (t.length < CUSTOM_LABEL_MIN || t.length > CUSTOM_LABEL_MAX) return null;
  // Shown back in lists and reports, so keep markup and symbol characters out, and start with a letter or digit.
  if (/[<>{}\[\]`\\|^~$%#@!*=;:"?]/.test(t)) return null;
  if (!/[A-Za-z0-9\u00C0-\uFFFF]/.test(t.charAt(0))) return null;
  return t;
}
