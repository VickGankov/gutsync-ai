import LegalLayout, { SUPPORT_EMAIL, type LegalSection } from "@/legal/LegalLayout";

const sections: LegalSection[] = [
  { title: "30-day money-back guarantee", body: [
    `Email ${SUPPORT_EMAIL} from your account address within 30 days of your first Premium charge and ask for a full refund. Include the receipt date. Never send a card number or health information.`,
    "The guarantee covers your entire first payment, including a first charge after a trial. The 30 days begin on the day you are first charged. Renewals and partial periods are excluded. We will cancel future billing when we process your refund. Legal rights remain unchanged.",
    "Report duplicate charges or billing mistakes at any time so we can correct them.",
  ]},
  { title: "Stop renewal", body: [
    "Choose Profile → Plan & billing → Cancel subscription and confirm. During a trial, cancel before the time shown to avoid the first charge. You keep access until the trial or paid period ends. Cancellation alone does not request a refund.",
  ]},
  { title: "How refunds are paid", body: [
    "Refunds go back to the original payment method through Stripe. Your bank may take several business days to show it.",
  ]},
  { title: "Founding members", body: [
    "The guarantee includes paid Founding Annual memberships. Complimentary access has no payment to refund.",
  ]},
  { title: "Contact", body: [`Billing questions or refund requests: ${SUPPORT_EMAIL}.`] },
];

export default function Refunds() {
  return <LegalLayout label="Refunds" title="Refunds & Cancellation" intro="How cancelling and refunds work for paid plans." sections={sections} />;
}
