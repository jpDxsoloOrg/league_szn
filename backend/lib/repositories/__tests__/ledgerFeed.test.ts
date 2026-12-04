import { describe, it, expect } from 'vitest';
import { mergeFeedSlices } from '../dynamo/DynamoLedgerRepository';
import { feedWindow, type LedgerEntry } from '../ledger';

const entry = (sortKey: string): LedgerEntry => ({
  playerId: 'p', sortKey, entryId: sortKey, createdAt: sortKey, kind: 'bonus', amount: 1, balanceAfter: 1,
  idempotencyKey: sortKey,
});

describe('mergeFeedSlices', () => {
  it('merges complete slices newest first and stops at the limit', () => {
    const page = mergeFeedSlices([
      { items: [entry('5'), entry('3')], frontier: null },
      { items: [entry('4'), entry('1')], frontier: null },
    ], '9', 3);
    expect(page.items.map((row) => row.sortKey)).toEqual(['5', '4', '3']);
    expect(page.nextCursor).toBe('3');
  });

  it('holds back rows below the highest frontier of a slice that stopped early', () => {
    // Slice B stopped at 6, so it may still hold rows between 6 and 2 that are newer than A's 2.
    const page = mergeFeedSlices([
      { items: [entry('8'), entry('2')], frontier: null },
      { items: [entry('7'), entry('6')], frontier: '6' },
    ], '9', 10);
    expect(page.items.map((row) => row.sortKey)).toEqual(['8', '7', '6']);
    expect(page.nextCursor).toBe('6');
  });

  it('drops the cursor row itself', () => {
    const page = mergeFeedSlices([{ items: [entry('5'), entry('4')], frontier: null }], '5', 10);
    expect(page.items.map((row) => row.sortKey)).toEqual(['4']);
    expect(page.nextCursor).toBeUndefined();
  });

  it('returns an empty page with a cursor when the filters skipped everything read so far', () => {
    const page = mergeFeedSlices([{ items: [], frontier: '3' }], '9', 10);
    expect(page).toEqual({ items: [], nextCursor: '3' });
  });
});

describe('feedWindow', () => {
  it('uses the lower of to and the cursor as the upper bound', () => {
    expect(feedWindow({ from: '2026-11-01', to: '2026-12-01', cursor: '2026-11-15T00:00:00.000Z#a' }))
      .toEqual({ lower: '2026-11-01', upper: '2026-11-15T00:00:00.000Z#a' });
    expect(feedWindow({})).toEqual({ lower: '0', upper: '9' });
  });
});
