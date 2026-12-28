import type { TKey } from "./i18n";

/** Refusals of the call times SQL (`before_call_slot_insert`, `book_call_slot`, `release_call_slot`). */
const ERRORS: [message: string, key: TKey][] = [
  ["too many open slots", "slotErrLimit"],
  ["slot must be in the future", "invalidTime"],
  ["slot too far ahead", "slotErrTooFar"],
  ["slot not available", "slotErrTaken"],
  ["this order cannot book a call", "slotErrOrder"],
  ["this time is not booked", "slotErrNotBooked"],
  ["this order is closed", "slotErrClosed"],
  ["this call already took place", "slotErrCallDone"],
  ["this time can no longer be released", "slotErrTooLate"],
  ["feature disabled", "featureOff"],
];

/** The text to show for a refused call time; null when the error is something else (e.g. network). */
export function callSlotErrorKey(message: string): TKey | null {
  return ERRORS.find(([m]) => message.includes(m))?.[1] ?? null;
}
