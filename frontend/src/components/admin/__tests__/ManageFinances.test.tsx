import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from '../../../i18n';

const { mockFinancesApi, mockEconomyApi } = vi.hoisted(() => ({
  mockFinancesApi: { getBalances: vi.fn(), getFeed: vi.fn() },
  mockEconomyApi: { getCatalog: vi.fn(), getConfig: vi.fn() },
}));

vi.mock('../../../services/api/finances.api', async () => {
  const actual = await vi.importActual<typeof import('../../../services/api/finances.api')>('../../../services/api/finances.api');
  return { ...actual, financesApi: mockFinancesApi };
});
vi.mock('../../../services/api/economy.api', async () => {
  const actual = await vi.importActual<typeof import('../../../services/api/economy.api')>('../../../services/api/economy.api');
  return { ...actual, economyApi: mockEconomyApi };
});

import ManageFinances from '../ManageFinances';

beforeEach(async () => {
  await i18n.changeLanguage('en');
  vi.clearAllMocks();
  mockEconomyApi.getCatalog.mockResolvedValue({ currencySymbol: '$' });
  mockFinancesApi.getBalances.mockResolvedValue({
    total: 1150,
    players: [
      { playerId: 'p1', name: 'Rock', currentWrestler: 'The Rock', balance: 1200, deactivated: false },
      { playerId: 'p3', name: 'Mankind', currentWrestler: 'Mick Foley', balance: 50, deactivated: true },
      { playerId: 'p2', name: 'Austin', currentWrestler: 'Stone Cold', balance: -100, deactivated: false },
    ],
  });
  mockFinancesApi.getFeed.mockResolvedValue({
    items: [
      { playerId: 'p1', playerName: 'Rock', entryId: 'e2', createdAt: '2026-11-30T20:00:00Z', kind: 'bonus', amount: 300, balanceAfter: 1200, note: 'Match of the night' },
      { playerId: 'p2', playerName: 'Austin', entryId: 'e1', createdAt: '2026-11-29T20:00:00Z', kind: 'fine', amount: -100, balanceAfter: -100, note: 'Pause abuse' },
    ],
    nextCursor: 'cursor-1',
  });
});

describe('ManageFinances', () => {
  it('lists balances with the totals and hides deactivated players by default', async () => {
    const user = userEvent.setup();
    render(<ManageFinances />);

    const table = await screen.findByRole('table', { name: 'Balances' });
    expect(within(table).getByText('Rock')).toBeInTheDocument();
    expect(within(table).getByText('-$100')).toBeInTheDocument();
    expect(within(table).queryByText('Mankind')).not.toBeInTheDocument();
    expect(screen.getByText('$1,150')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Show deactivated players'));
    expect(within(table).getByText('Mankind')).toBeInTheDocument();
  });

  it('shows the payouts feed and pages it', async () => {
    const user = userEvent.setup();
    render(<ManageFinances />);

    await user.click(await screen.findByRole('tab', { name: 'Payouts' }));
    const table = await screen.findByRole('table', { name: 'Payouts' });
    expect(within(table).getByText('+$300')).toBeInTheDocument();
    expect(within(table).getByText('Pause abuse')).toBeInTheDocument();
    expect(screen.getByText('2 entries shown: $300 paid in, $100 taken out.')).toBeInTheDocument();

    mockFinancesApi.getFeed.mockResolvedValueOnce({ items: [] });
    await user.click(screen.getByRole('button', { name: 'Show older entries' }));
    expect(mockFinancesApi.getFeed).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'cursor-1' }));
  });

  it('opens a player\'s history in the payouts tab', async () => {
    const user = userEvent.setup();
    render(<ManageFinances />);

    const table = await screen.findByRole('table', { name: 'Balances' });
    const rockRow = within(table).getByText('Rock').closest('tr');
    await user.click(within(rockRow as HTMLElement).getByRole('button', { name: 'History' }));

    expect(await screen.findByRole('table', { name: 'Payouts' })).toBeInTheDocument();
    expect(mockFinancesApi.getFeed).toHaveBeenLastCalledWith(expect.objectContaining({ playerId: 'p1' }), expect.anything());
  });
});
