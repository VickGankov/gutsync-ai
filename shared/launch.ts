export const CAP = 50;
export const OFFER_VERSION = "2026-12-30-v1";
export type Offer = "founding" | "year" | "month" | "partner";
export function disclosure(offer: Offer) {
  const terms = {
    founding:
      "Card required. $0 today for a 14-day trial. Then $59 each year for the life of this uninterrupted subscription. Cancel before the trial ends to avoid the first charge.",
    year: "$99 today and every year thereafter.",
    month: "$9.99 today and every month thereafter.",
    partner:
      "$79.20 today for the first year (20% off $99), then $99 each year.",
  }[offer];
  return (
    terms +
    " Taxes may apply. Renews automatically until you cancel in Profile → Plan & billing → Cancel subscription. Full refund on request within 30 days of your first charge."
  );
}
export function remaining(claimed: number) {
  return Number.isInteger(claimed) && claimed >= 0 && claimed < CAP
    ? CAP - claimed
    : 0;
}
