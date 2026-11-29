import { Info } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { HELP, type HelpTopic } from "@/lib/help";

/** Small (i) that opens a short "how this works" sheet. Pulled by the person, never pushed at them. */
export default function InfoSheet({ topic, className = "" }: { topic: HelpTopic; className?: string }) {
  const h = HELP[topic];
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button type="button" aria-label={`How ${h.title.toLowerCase()} works`}
          className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border border-[color-mix(in_oklab,var(--action)_35%,var(--border))] bg-card text-[var(--action)] shadow-sm active:scale-95 ${className}`}>
          <Info className="h-3.5 w-3.5" />
        </button>
      </SheetTrigger>
      <SheetContent side="bottom" className="mx-auto max-w-lg rounded-t-3xl pb-8">
        <SheetHeader>
          <SheetTitle className="font-serif text-xl">{h.title}</SheetTitle>
          <SheetDescription className="sr-only">How {h.title} works</SheetDescription>
        </SheetHeader>
        <ul className="px-4 space-y-3 text-sm leading-relaxed">
          {h.lines.map(l => (
            <li key={l} className="flex gap-2"><span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--action)]" /><span>{l}</span></li>
          ))}
        </ul>
        {h.tip && <p className="mx-4 mt-4 rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">{h.tip}</p>}
      </SheetContent>
    </Sheet>
  );
}
