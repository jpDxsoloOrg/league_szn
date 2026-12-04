/**
 * Bonuses: a GM pays a player a one-off amount, the opposite of a fine. A bonus
 * is a positive `bonus` ledger entry; rescinding it posts one negative
 * `bonusRescinded` entry keyed on the bonus's entryId, so it is taken back at
 * most once. Taking a bonus back may leave the balance below zero.
 */

export const BONUS_REASON_MAX_LENGTH = 500;
export const BONUS_REQUEST_ID_MAX_LENGTH = 100;
/** Guards against a typo paying out millions. */
export const BONUS_MAX_AMOUNT = 1_000_000;

export function bonusKey(playerId: string, requestId: string): string {
  return `bonus#${playerId}#${requestId}`;
}

/** Key of the one rescind a bonus can ever get. */
export function bonusRescindKey(bonusEntryId: string): string {
  return `bonus#${bonusEntryId}#rescind`;
}
