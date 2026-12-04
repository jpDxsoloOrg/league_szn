import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import RecordSummary from '../RecordSummary';

const record = { wins: 7, losses: 3, draws: 0 };

describe('RecordSummary', () => {
  it('leaves out the standard/simulated split without a breakdown', () => {
    render(<RecordSummary record={record} />);
    expect(screen.queryByText('publicProfile.recordSplit.title')).not.toBeInTheDocument();
  });

  it('shows standard, simulated and combined records with win rates', () => {
    render(
      <RecordSummary
        record={record}
        breakdown={{
          standard: { wins: 5, losses: 3, draws: 0 },
          simulated: { wins: 2, losses: 0, draws: 0 },
          combined: record,
        }}
      />,
    );

    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText('publicProfile.recordSplit.standard')).toBeInTheDocument();
    expect(within(rows[0]).getByText('5-3-0')).toBeInTheDocument();
    expect(within(rows[0]).getByText('62.5%')).toBeInTheDocument();
    expect(within(rows[1]).getByText('publicProfile.recordSplit.simulated')).toBeInTheDocument();
    expect(within(rows[1]).getByText('2-0-0')).toBeInTheDocument();
    expect(within(rows[2]).getByText('publicProfile.recordSplit.combined')).toBeInTheDocument();
    expect(within(rows[2]).getByText('7-3-0')).toBeInTheDocument();
  });
});
