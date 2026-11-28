// Turns iotec's technical failure reasons (e.g. "Error processing request") into
// something a reader can act on. The raw reason is still saved on the transaction,
// so admins can see exactly what iotec said on the Transactions page.

const GENERIC_FAILURE = "Mobile Money payment failed. Try again in a moment.";

// Checked in order; the first rule whose pattern matches iotec's message wins.
const RULES: { pattern: RegExp; message: string }[] = [
  {
    pattern: /insufficient|not enough|low balance|balance/i,
    message:
      "Your Mobile Money balance isn't enough for this payment. Top up your account and try again.",
  },
  {
    pattern: /pin/i,
    message: "The Mobile Money PIN entered was incorrect. Please try again with the correct PIN.",
  },
  {
    pattern: /cancel|reject|declin|denied/i,
    message: "The payment was cancelled on your phone. Try again when you're ready to approve it.",
  },
  {
    pattern: /time ?out|timed out|expired|no response/i,
    message:
      "The payment prompt expired before it was approved. Try again and enter your PIN as soon as the prompt appears.",
  },
  {
    pattern: /not registered|invalid (msisdn|number|phone|account)|unknown subscriber|subscriber not found|msisdn/i,
    message:
      "This number isn't registered for Mobile Money. Check the number, or use a different one.",
  },
  {
    pattern: /limit|exceed/i,
    message:
      "This payment is over your Mobile Money transaction limit. Contact your network or try another number.",
  },
  {
    // Our own message for a request iotec never received; it's already reader-friendly.
    pattern: /never reached iotecPay/i,
    message: "The payment request didn't go through, and you haven't been charged. Please try again.",
  },
];

export function friendlyFailureMessage(raw: string | null | undefined): string {
  if (!raw) return GENERIC_FAILURE;
  return RULES.find((rule) => rule.pattern.test(raw))?.message ?? GENERIC_FAILURE;
}
