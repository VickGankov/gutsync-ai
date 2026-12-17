import { groupsForNames, type Confirmation } from "./triggerConfirm";

// Never let generated text pick the next test. Only offer a specific setup
// when there is one unambiguous group and no test underway.
export function patternAction(names: string[], result: Confirmation | null | undefined, activeGroup: string | null | undefined) {
  const groups = groupsForNames(names);
  if (result?.state === "tolerated" || result?.state === "confirmed")
    return { href: "/reintro?view=map", label: "Review your test result" };
  // The single active challenge card already owns the check-in link.
  if (activeGroup !== null || groups.length !== 1) return null;
  return { href: "/reintro?group=" + groups[0], label: result ? "Review retest options" : "Explore a matching challenge" };
}
