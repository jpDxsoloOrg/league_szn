import type { GmInterferenceStatus, ShopLedgerEntry } from '../../services/api/shop.api';
import type { BadgeTone } from '../ui/Badge';

/** Badge tone per GM interference status, shared by the shop and the GM queue (ECO-14). */
export const GM_STATUS_TONES: Record<GmInterferenceStatus, BadgeTone> = {
  pending: 'warning',
  delivered: 'win',
  partial: 'primary',
  taken: 'loss',
  refunded: 'neutral',
};

/** Entries of `kind`, and the ids of those already undone by a `rescindKind` entry. */
function splitRescindable(
  entries: readonly ShopLedgerEntry[],
  kind: string,
  rescindKind: string,
): { items: ShopLedgerEntry[]; rescinded: Set<string> } {
  const rescinded = new Set(
    entries
      .filter((entry) => entry.kind === rescindKind && entry.refType === 'ledgerEntry' && entry.refId)
      .map((entry) => entry.refId as string),
  );
  return { items: entries.filter((entry) => entry.kind === kind), rescinded };
}

/** Fines (`fine` entries) and the ids of the fines already rescinded. */
export function splitFines(entries: readonly ShopLedgerEntry[]): { fines: ShopLedgerEntry[]; rescinded: Set<string> } {
  const { items, rescinded } = splitRescindable(entries, 'fine', 'fineRescinded');
  return { fines: items, rescinded };
}

/** Bonuses (`bonus` entries) and the ids of the bonuses already taken back. */
export function splitBonuses(entries: readonly ShopLedgerEntry[]): { bonuses: ShopLedgerEntry[]; rescinded: Set<string> } {
  const { items, rescinded } = splitRescindable(entries, 'bonus', 'bonusRescinded');
  return { bonuses: items, rescinded };
}
