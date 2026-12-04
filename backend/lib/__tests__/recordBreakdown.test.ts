import { describe, expect, it } from 'vitest';
import { buildRecordBreakdown, buildSeasonBreakdown, simulatedRecordFor } from '../recordBreakdown';

const sim = { status: 'completed', resultSource: 'simulation' } as const;

describe('simulatedRecordFor', () => {
  it('counts wins, losses and draws from sim-settled completed matches only', () => {
    const record = simulatedRecordFor('p1', [
      { ...sim, winners: ['p1'], losers: ['p2'] },
      { ...sim, winners: ['p2'], losers: ['p1'] },
      { ...sim, winners: ['p1', 'p2'], losers: [], isDraw: true },
      { status: 'completed', resultSource: 'manual', winners: ['p1'], losers: ['p2'] },
      { status: 'completed', winners: ['p1'], losers: ['p2'] },
      { status: 'scheduled', resultSource: 'simulation', winners: ['p1'] },
      { ...sim, winners: ['p3'], losers: ['p2'] },
    ]);
    expect(record).toEqual({ wins: 1, losses: 1, draws: 1 });
  });
});

describe('buildRecordBreakdown', () => {
  it('takes the stored record as combined and the rest as standard', () => {
    const breakdown = buildRecordBreakdown(
      { playerId: 'p1', wins: 10, losses: 4, draws: 1 },
      [{ ...sim, winners: ['p1'], losers: ['p2'] }, { ...sim, winners: ['p2'], losers: ['p1'] }],
    );
    expect(breakdown).toEqual({
      standard: { wins: 9, losses: 3, draws: 1 },
      simulated: { wins: 1, losses: 1, draws: 0 },
      combined: { wins: 10, losses: 4, draws: 1 },
    });
  });

  it('never shows a negative standard count', () => {
    const breakdown = buildRecordBreakdown({ playerId: 'p1' }, [{ ...sim, winners: ['p1'], losers: ['p2'] }]);
    expect(breakdown.standard).toEqual({ wins: 0, losses: 0, draws: 0 });
    expect(breakdown.combined).toEqual({ wins: 0, losses: 0, draws: 0 });
  });
});

describe('buildSeasonBreakdown', () => {
  it('counts only that season\'s sim results against the season standing', () => {
    const breakdown = buildSeasonBreakdown('p1', 's1', { wins: 3, losses: 1, draws: 0 }, [
      { ...sim, seasonId: 's1', winners: ['p1'], losers: ['p2'] },
      { ...sim, seasonId: 's2', winners: ['p1'], losers: ['p2'] },
      { ...sim, winners: ['p2'], losers: ['p1'] },
    ]);
    expect(breakdown).toEqual({
      standard: { wins: 2, losses: 1, draws: 0 },
      simulated: { wins: 1, losses: 0, draws: 0 },
      combined: { wins: 3, losses: 1, draws: 0 },
    });
  });

  it('gives 0-0-0 rows for a season with no standing', () => {
    const breakdown = buildSeasonBreakdown('p1', 's1', undefined, []);
    expect(breakdown.combined).toEqual({ wins: 0, losses: 0, draws: 0 });
  });
});
