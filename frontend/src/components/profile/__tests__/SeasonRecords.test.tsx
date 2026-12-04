import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { standard?: string; simulated?: string }) =>
      opts?.standard ? `${key}:${opts.standard}|${opts.simulated}` : key,
  }),
}));

import SeasonRecords from '../SeasonRecords';

const season = { seasonId: 's1', seasonName: 'Season 1', seasonStatus: 'completed' };

describe('SeasonRecords', () => {
  it('shows the standard and simulated split under a season with results', () => {
    render(
      <SeasonRecords
        seasons={[{
          ...season, wins: 3, losses: 1, draws: 0,
          breakdown: {
            standard: { wins: 2, losses: 1, draws: 0 },
            simulated: { wins: 1, losses: 0, draws: 0 },
            combined: { wins: 3, losses: 1, draws: 0 },
          },
        }]}
      />,
    );
    expect(screen.getByText('3-1-0')).toBeInTheDocument();
    expect(screen.getByText('publicProfile.recordSplit.seasonLine:2-1-0|1-0-0')).toBeInTheDocument();
  });

  it('leaves the split out for a season with no results or no breakdown', () => {
    const empty = { standard: { wins: 0, losses: 0, draws: 0 }, simulated: { wins: 0, losses: 0, draws: 0 }, combined: { wins: 0, losses: 0, draws: 0 } };
    render(
      <SeasonRecords
        seasons={[
          { ...season, wins: 0, losses: 0, draws: 0, breakdown: empty },
          { ...season, seasonId: 's2', wins: 2, losses: 0, draws: 0 },
        ]}
      />,
    );
    expect(screen.queryByText(/seasonLine/)).not.toBeInTheDocument();
  });
});
