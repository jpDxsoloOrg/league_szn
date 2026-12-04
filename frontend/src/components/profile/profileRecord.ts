export interface WinLossRecord {
  wins: number;
  losses: number;
  draws: number;
}

/**
 * The all-time record split by how results were settled, from the player
 * endpoints. `combined` is the stored record the standings use.
 */
export interface RecordBreakdown {
  standard: WinLossRecord;
  simulated: WinLossRecord;
  combined: WinLossRecord;
}

export interface SeasonRecord extends WinLossRecord {
  seasonId: string;
  seasonName: string;
  seasonStatus: string;
  /** Standard and simulated split of this season's record. */
  breakdown?: RecordBreakdown;
}

export function formatRecord({ wins, losses, draws }: WinLossRecord): string {
  return `${wins}-${losses}-${draws}`;
}

/** A dash with no matches played, the same as Standings and faction pages. */
export function getWinPercentage({ wins, losses, draws }: WinLossRecord): string {
  const total = wins + losses + draws;
  if (total === 0) return '-';
  return `${((wins / total) * 100).toFixed(1)}%`;
}

/** Colour band for a win rate. Empty when no matches have been played. */
export function getWinTone({ wins, losses, draws }: WinLossRecord): '' | 'high' | 'medium' | 'low' {
  const total = wins + losses + draws;
  if (total === 0) return '';
  const percentage = (wins / total) * 100;
  if (percentage >= 60) return 'high';
  if (percentage >= 40) return 'medium';
  return 'low';
}
