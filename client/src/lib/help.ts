/** Short, static "how this works" text for the (i) sheets. No compound names, no dosing advice. */
export type HelpTopic = "protocol" | "weight" | "triggers" | "supplements" | "gutscore";

export const HELP: Record<HelpTopic, { title: string; lines: string[]; tip?: string }> = {
  protocol: {
    title: "Dose log",
    lines: [
      "Tap Log on a compound to record a dose in one tap. We remember your site rotation and when the next one is due.",
      "Tap Edit on a logged dose to fix the amount, site, note or time.",
      "Open Details for streaks, notes and the schedule. Symptoms you log show up by day since a dose.",
    ],
    tip: "Doses and compounds are never sent to the AI.",
  },
  weight: {
    title: "Weight",
    lines: [
      "Dots are your weigh-ins. The line is a smoothed trend, so one heavy day doesn't change the picture.",
      "Shaded bands mark when a protocol started or changed.",
      "Set a goal to see roughly when you'd reach it at your current pace.",
    ],
    tip: "Weigh in at the same time each morning for the cleanest trend.",
  },
  triggers: {
    title: "Possible triggers",
    lines: [
      "We count how often a food is followed by a symptom within a few hours, and compare that to your other meals.",
      "Labels say \"possible\" until there's enough data. More meals make the estimate tighter.",
      "If a symptom also followed a logged dose, we flag it so you don't blame the food by mistake.",
    ],
    tip: "Counting, not guessing: these are patterns in your own logs, not a diagnosis.",
  },
  supplements: {
    title: "Supplements",
    lines: [
      "Tick what you took today. Tap a dose to change it.",
      "Your supplements show next to your blood work so you can see them together.",
    ],
  },
  gutscore: {
    title: "Gut score",
    lines: [
      "A 0 to 100 score for the last 7 days, based on how many symptoms you logged and how severe they were.",
      "Fewer and milder symptoms raise it. It's a trend to watch, not a grade.",
    ],
  },
};
