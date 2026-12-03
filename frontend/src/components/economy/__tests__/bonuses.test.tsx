import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from '../../../i18n';

const { mockFinesApi, mockBonusesApi, mockEconomyApi } = vi.hoisted(() => ({
  mockFinesApi: { getPlayerLedger: vi.fn() },
  mockBonusesApi: { issue: vi.fn(), rescind: vi.fn() },
  mockEconomyApi: { getConfig: vi.fn() },
}));

vi.mock('../../../services/api/fines.api', async () => {
  const actual = await vi.importActual<typeof import('../../../services/api/fines.api')>('../../../services/api/fines.api');
  return { ...actual, finesApi: mockFinesApi };
});
vi.mock('../../../services/api/finances.api', async () => {
  const actual = await vi.importActual<typeof import('../../../services/api/finances.api')>('../../../services/api/finances.api');
  return { ...actual, bonusesApi: mockBonusesApi };
});
vi.mock('../../../services/api/economy.api', async () => {
  const actual = await vi.importActual<typeof import('../../../services/api/economy.api')>('../../../services/api/economy.api');
  return { ...actual, economyApi: mockEconomyApi };
});

import PlayerBonusModal from '../PlayerBonusModal';
import { splitBonuses } from '../economyDisplay';

beforeEach(async () => {
  await i18n.changeLanguage('en');
  vi.clearAllMocks();
  mockEconomyApi.getConfig.mockResolvedValue({ settings: { currencySymbol: '$', finePresets: [] } });
  mockFinesApi.getPlayerLedger.mockResolvedValue({
    playerId: 'p1',
    balance: 500,
    items: [
      { playerId: 'p1', entryId: 'r1', createdAt: '2026-11-19T00:00:00Z', kind: 'bonusRescinded', amount: -50, balanceAfter: 500, refType: 'ledgerEntry', refId: 'b1' },
      { playerId: 'p1', entryId: 'b2', createdAt: '2026-11-18T00:00:00Z', kind: 'bonus', amount: 200, balanceAfter: 550, note: 'Match of the night' },
      { playerId: 'p1', entryId: 'b1', createdAt: '2026-11-17T00:00:00Z', kind: 'bonus', amount: 50, balanceAfter: 350, note: 'Wrong player' },
      { playerId: 'p1', entryId: 'f1', createdAt: '2026-11-16T00:00:00Z', kind: 'fine', amount: -25, balanceAfter: 300, note: 'Late' },
    ],
  });
});

describe('splitBonuses', () => {
  it('keeps bonuses and marks the ones taken back', () => {
    const { bonuses, rescinded } = splitBonuses([
      { playerId: 'p', entryId: 'r', createdAt: '', kind: 'bonusRescinded', amount: -5, balanceAfter: 0, refType: 'ledgerEntry', refId: 'b' },
      { playerId: 'p', entryId: 'b', createdAt: '', kind: 'bonus', amount: 5, balanceAfter: 5 },
      { playerId: 'p', entryId: 'f', createdAt: '', kind: 'fine', amount: -5, balanceAfter: 0 },
    ]);
    expect(bonuses.map((entry) => entry.entryId)).toEqual(['b']);
    expect([...rescinded]).toEqual(['b']);
  });
});

describe('PlayerBonusModal', () => {
  it('pays a bonus once amount and reason are filled in', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    mockBonusesApi.issue.mockResolvedValue({ entry: { amount: 300 }, balance: 800, alreadyApplied: false });
    render(<PlayerBonusModal player={{ playerId: 'p1', name: 'Rock' }} onClose={vi.fn()} onChanged={onChanged} />);

    const dialog = await screen.findByRole('dialog', { name: 'Bonus: Rock' });
    expect(await within(dialog).findByText('Balance: $500')).toBeInTheDocument();
    const pay = within(dialog).getByRole('button', { name: 'Pay Rock' });
    await user.type(within(dialog).getByLabelText('Amount'), '300');
    expect(pay).toBeDisabled();

    await user.type(within(dialog).getByLabelText('Reason (shown to the player)'), 'Best promo');
    expect(pay).toBeEnabled();
    await user.click(pay);

    expect(mockBonusesApi.issue).toHaveBeenCalledWith('p1', { amount: 300, reason: 'Best promo', requestId: expect.any(String) });
    expect(onChanged).toHaveBeenCalled();
  });

  it('lists only bonuses and takes one back after confirming', async () => {
    const user = userEvent.setup();
    mockBonusesApi.rescind.mockResolvedValue({});
    render(<PlayerBonusModal player={{ playerId: 'p1', name: 'Rock' }} onClose={vi.fn()} />);

    const dialog = await screen.findByRole('dialog', { name: 'Bonus: Rock' });
    expect(await within(dialog).findByText('Match of the night')).toBeInTheDocument();
    expect(within(dialog).queryByText('Late')).not.toBeInTheDocument();
    expect(within(dialog).getByText('Taken back')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Take back' }));
    expect(within(dialog).getByText('Take back this $200 bonus? Their balance can go below zero.')).toBeInTheDocument();
    const buttons = within(dialog).getAllByRole('button', { name: 'Take back' });
    await user.click(buttons[buttons.length - 1]);
    expect(mockBonusesApi.rescind).toHaveBeenCalledWith('b2');
  });
});
