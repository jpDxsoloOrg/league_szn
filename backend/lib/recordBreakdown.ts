import type { Match } from './repositories/types';

export interface WinLossRecord {
  wins: number;
  losses: number;
  draws: number;
}

/**
 * A player's all-time record split by how each result was settled.
 * `combined` is the player's stored record (the one standings use).
 * `simulated` counts completed matches settled by the official sim
 * (`resultSource: 'simulation'`), and `standard` is the rest.
 */
export interface RecordBreakdown {
  standard: WinLossRecord;
  simulated: WinLossRecord;
  combined: WinLossRecord;
}

type RecordFields = { wins?: number; losses?: number; draws?: number };
type ResultMatch = Pick<Match, 'status' | 'resultSource' | 'winners' | 'losers' | 'isDraw'>;

/** Win, loss and draw counts from the sim-settled matches among `matches`. */
export function simulatedRecordFor(playerId: string, matches: readonly ResultMatch[]): WinLossRecord {
  const record: WinLossRecord = { wins: 0, losses: 0, draws: 0 };
  for (const match of matches) {
    if (match.status !== 'completed' || match.resultSource !== 'simulation') continue;
    // As in recordMatchResult: a draw lists every participant as a winner.
    if (match.winners?.includes(playerId)) {
      if (match.isDraw) record.draws += 1;
      else record.wins += 1;
    } else if (!match.isDraw && match.losers?.includes(playerId)) {
      record.losses += 1;
    }
  }
  return record;
}

/**
 * Splits a stored record into standard and simulated results, counting the
 * simulated part from `matches`. Standard is the stored total minus the
 * simulated count, never below 0, so the three always line up with the
 * record shown in the standings.
 */
export function splitRecord(
  playerId: string,
  stored: RecordFields,
  matches: readonly ResultMatch[],
): RecordBreakdown {
  const combined: WinLossRecord = {
    wins: stored.wins ?? 0,
    losses: stored.losses ?? 0,
    draws: stored.draws ?? 0,
  };
  const simulated = simulatedRecordFor(playerId, matches);
  return {
    standard: {
      wins: Math.max(0, combined.wins - simulated.wins),
      losses: Math.max(0, combined.losses - simulated.losses),
      draws: Math.max(0, combined.draws - simulated.draws),
    },
    simulated,
    combined,
  };
}

/** The player's all-time record split into standard and simulated results. */
export function buildRecordBreakdown(
  player: RecordFields & { playerId: string },
  matches: readonly ResultMatch[],
): RecordBreakdown {
  return splitRecord(player.playerId, player, matches);
}

/** The same split for one season, from that season's standing and matches. */
export function buildSeasonBreakdown(
  playerId: string,
  seasonId: string,
  standing: RecordFields | undefined,
  matches: readonly (ResultMatch & { seasonId?: string })[],
): RecordBreakdown {
  return splitRecord(playerId, standing ?? {}, matches.filter((match) => match.seasonId === seasonId));
}
