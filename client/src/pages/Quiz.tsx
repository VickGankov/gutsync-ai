import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { REINTRO_GROUP_INFO as info } from "@shared/reintro";
import { groups, orderFor } from "@shared/quiz";
export default function Quiz() {
  const [answers, set] = useState<number[]>([]);
  const offer = trpc.launchInfo.useQuery(undefined, {
    retry: false,
    staleTime: 0,
  });
  const g = groups[answers.length];
  const order = orderFor(answers);
  return (
    <main className="mx-auto max-w-lg px-5 py-10">
      <a className="text-lg font-semibold" href="/">
        Triggerplate
      </a>
      <div className="mt-8 space-y-4 rounded-3xl p-6 bg-card border">
        {g ? (
          <>
            <p className="text-sm text-primary font-medium">
              Your reintroduction priorities · {answers.length + 1} of 6
            </p>
            <progress
              className="w-full accent-primary"
              max={6}
              value={answers.length + 1}
            />
            <h1 className="text-3xl">
              How much would you like to bring back{" "}
              {info[g].testFood.toLowerCase()}?
            </h1>
            <p className="text-sm text-muted-foreground">
              Rank six food groups by what matters to you. Choose Skip for an
              allergy, medical restriction, or a food you want to avoid.
            </p>
            {["A lot", "Somewhat", "A little", "Skip this group"].map(
              (label, i) => (
                <Button
                  className="w-full"
                  variant={i ? "outline" : "default"}
                  key={label}
                  onClick={() => set([...answers, 3 - i])}
                >
                  {label}
                </Button>
              )
            )}
            <p className="text-sm">
              Your answers stay on this screen. No account needed.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-3xl">Your discussion list</h1>
            <p>
              Based on your preferences only. Ties follow the question order.
              This cannot identify a sensitivity or determine when it is safe to
              reintroduce foods.
            </p>
            {order.length ? (
              <ol className="list-decimal pl-5 space-y-2">
                {order.map(k => (
                  <li key={k}>
                    <b>{info[k].label}</b> · {info[k].testFood}
                  </li>
                ))}
              </ol>
            ) : (
              <p>You skipped every group. No tests suggested.</p>
            )}
            <p className="text-sm">
              Review this order with your dietitian before trying anything.
              Never challenge a suspected allergy.
            </p>
            {offer.data?.signup && (
              <section className="rounded-xl bg-muted p-4 space-y-2">
                <h2 className="font-semibold">Optional email updates</h2>
                <p className="text-sm">
                  Subscribe through MailerLite for Triggerplate news. Your
                  answers stay here. Unsubscribe anytime.
                </p>
                <a
                  href={offer.data.signup}
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  Join the email list
                </a>
              </section>
            )}
            <section className="space-y-2">
              <h2 className="text-xl font-semibold">
                Keep a reintroduction diary
              </h2>
              {offer.data?.remaining ? (
                <>
                  <p className="text-sm">
                    {offer.data.remaining} of 50 founding spots available. Card
                    required for 14 days free. Then $59 per year while
                    subscribed, plus applicable taxes. Cancel in Plan &amp;
                    billing before the trial ends to avoid the charge.
                  </p>
                  <a
                    className="block underline"
                    href="/auth?mode=signup&next=/billing"
                  >
                    Review the trial
                  </a>
                </>
              ) : null}
              <a className="block underline" href="/auth?mode=signup">
                Start free without a card
              </a>
            </section>
            <button className="underline" onClick={() => set([])}>
              Start over
            </button>
          </>
        )}
        {answers.length > 0 && (
          <button
            className="block text-sm underline"
            onClick={() => set(answers.slice(0, -1))}
          >
            Back one question
          </button>
        )}
      </div>
      <a
        href="/health-data-privacy"
        className="inline-block underline mt-5 text-sm"
      >
        Consumer Health Data Privacy Policy
      </a>
    </main>
  );
}
