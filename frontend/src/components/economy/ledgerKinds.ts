import type { LucideIcon } from 'lucide-react';
import {
  Banknote,
  CalendarClock,
  Gavel,
  Gift,
  RotateCcw,
  ShoppingCart,
  SlidersHorizontal,
  Trophy,
  Undo2,
} from 'lucide-react';
import type { LedgerEntryKind } from '../../services/api/contracts.api';

export const KIND_ICONS: Record<LedgerEntryKind, LucideIcon> = {
  perMatchPay: Banknote,
  winBonus: Trophy,
  salary: CalendarClock,
  fine: Gavel,
  fineRescinded: Undo2,
  purchase: ShoppingCart,
  refund: RotateCcw,
  gmAdjust: SlidersHorizontal,
  reversal: Undo2,
  bonus: Gift,
  bonusRescinded: Undo2,
};

/** English fallbacks for `wallet.kinds.*`. */
export const KIND_LABELS: Record<LedgerEntryKind, string> = {
  perMatchPay: 'Match pay',
  winBonus: 'Win bonus',
  salary: 'Weekly salary',
  fine: 'Fine',
  fineRescinded: 'Fine cancelled',
  purchase: 'Shop purchase',
  refund: 'Refund',
  gmAdjust: 'Balance correction',
  reversal: 'Match pay reversed',
  bonus: 'Bonus',
  bonusRescinded: 'Bonus taken back',
};
