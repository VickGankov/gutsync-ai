import { FlaskConical } from "lucide-react";
import { Link } from "wouter";
import { currentChallengeDay } from "@shared/reintro";

interface Challenge {
  startedAt: number;
  testFood: string;
  checkIns?: unknown[] | null;
}

export default function ChallengeLink({ challenge }: { challenge: Challenge }) {
  const day = Math.max(1, Math.min(3, currentChallengeDay(challenge.startedAt, Date.now(), new Date().getTimezoneOffset())));
  const due = (challenge.checkIns?.length ?? 0) < day;
  return (
    <Link href="/reintro" className="flex items-center gap-3 rounded-2xl border bg-card p-4 mb-4 hover:border-primary/50">
      <FlaskConical aria-hidden className="size-5 shrink-0 text-primary" />
      <div className="flex-1 min-w-0">
        <p className="font-semibold break-words">{challenge.testFood} challenge</p>
        <p className="text-sm text-muted-foreground">Day {day} of 3</p>
      </div>
      <span className="rounded-full bg-volt text-volt-foreground text-sm font-semibold px-4 py-2">{due ? "Check in" : "View"}</span>
    </Link>
  );
}
