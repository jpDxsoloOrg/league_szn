import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { APIGatewayProxyEvent } from 'aws-lambda';

const { createNotification } = vi.hoisted(() => ({ createNotification: vi.fn() }));

vi.mock('uuid', async () => {
  const { randomUUID } = await import('node:crypto');
  return { v4: () => randomUUID() };
});
vi.mock('../../../lib/authenticate', async () => {
  const { fakeAuthenticate } = await import('../../__tests__/visibilityTestHelpers');
  return { authenticate: fakeAuthenticate };
});
vi.mock('../../../lib/notifications', () => ({ createNotification }));

import { buildInMemoryRepositories } from '../../../lib/repositories/inMemory';
import {
  resetRepositoriesForTesting,
  setRepositoriesForTesting,
  type Repositories,
} from '../../../lib/repositories';
import { handler as playersRouter } from '../../players/handler';
import { bearer, call, makeEvent } from '../../__tests__/visibilityTestHelpers';
import type { BonusResult, RescindBonusResult } from '../bonuses';

type Auth = Pick<APIGatewayProxyEvent, 'headers'>;
const GM: Auth = bearer('gm-sub', 'Moderator');

let repos: Repositories;
let playerId: string;

const bonus = (body: Record<string, unknown>, auth: Auth = GM) =>
  call<BonusResult & { message?: string }>(playersRouter, makeEvent({
    ...auth,
    httpMethod: 'POST',
    resource: '/players/{playerId}/bonuses',
    path: `/players/${playerId}/bonuses`,
    pathParameters: { playerId },
    body: JSON.stringify(body),
  }));

const rescind = (entryId: string, body: Record<string, unknown> = {}, auth: Auth = GM) =>
  call<RescindBonusResult & { message?: string }>(playersRouter, makeEvent({
    ...auth,
    httpMethod: 'POST',
    resource: '/bonuses/{entryId}/rescind',
    path: `/bonuses/${entryId}/rescind`,
    pathParameters: { entryId },
    body: JSON.stringify(body),
  }));

const balance = async () => (await repos.roster.players.findById(playerId))?.balance ?? 0;

beforeEach(async () => {
  repos = buildInMemoryRepositories();
  setRepositoriesForTesting(repos);
  playerId = (await repos.roster.players.create({ name: 'Rock', currentWrestler: 'The Rock' })).playerId;
  await repos.roster.players.update(playerId, { userId: 'rock-sub' });
  createNotification.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  resetRepositoriesForTesting();
  vi.restoreAllMocks();
});

describe('POST /players/{playerId}/bonuses', () => {
  it('pays the amount, records the reason and tells the player', async () => {
    const { statusCode, body } = await bonus({ amount: 300, reason: 'Match of the night' });

    expect(statusCode).toBe(201);
    expect(body.entry).toMatchObject({
      kind: 'bonus', amount: 300, balanceAfter: 300, note: 'Match of the night', actorUserId: 'gm-sub',
    });
    expect(body.balance).toBe(300);
    expect(await balance()).toBe(300);
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotification.mock.calls[0][0]).toMatchObject({
      userId: 'rock-sub', type: 'bonus_issued', sourceId: body.entry.entryId, sourceType: 'economy',
    });
    expect(createNotification.mock.calls[0][0].message).toContain('Match of the night');
  });

  it('links a match', async () => {
    const match = await repos.competition.matches.create({
      matchId: 'm-1', date: '2026-11-20T00:00:00.000Z', participants: [playerId], status: 'completed',
    });
    const { body } = await bonus({ amount: 50, reason: 'Great finish', matchId: match.matchId });
    expect(body.entry).toMatchObject({ refType: 'match', refId: match.matchId });
  });

  it('pays a resent requestId once', async () => {
    const first = await bonus({ amount: 10, reason: 'x', requestId: 'req-1' });
    const second = await bonus({ amount: 10, reason: 'x', requestId: 'req-1' });
    expect(second.statusCode).toBe(200);
    expect(second.body.alreadyApplied).toBe(true);
    expect(second.body.entry.entryId).toBe(first.body.entry.entryId);
    expect(await balance()).toBe(10);
  });

  it('does not notify an unlinked player', async () => {
    playerId = (await repos.roster.players.create({ name: 'Mankind', currentWrestler: 'Mankind' })).playerId;
    expect((await bonus({ amount: 10, reason: 'x' })).statusCode).toBe(201);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it.each([
    [{ amount: 10 }],
    [{ amount: 10, reason: '   ' }],
    [{ reason: 'x' }],
    [{ amount: 0, reason: 'x' }],
    [{ amount: -5, reason: 'x' }],
    [{ amount: 2.5, reason: 'x' }],
    [{ amount: 1_000_001, reason: 'x' }],
    [{ amount: '10', reason: 'x' }],
    [{ amount: 10, reason: 'x'.repeat(501) }],
    [{ amount: 10, reason: 'x', matchId: '' }],
  ])('rejects %j', async (body) => {
    const { statusCode } = await bonus(body);
    expect(statusCode).toBe(400);
    expect(await balance()).toBe(0);
  });

  it('returns 404 for an unknown player or match', async () => {
    expect((await bonus({ amount: 10, reason: 'x', matchId: 'missing' })).statusCode).toBe(404);
    playerId = 'nobody';
    expect((await bonus({ amount: 10, reason: 'x' })).statusCode).toBe(404);
  });

  it.each([['Wrestler'], ['Fantasy']])('refuses %s with 403', async (role) => {
    const { statusCode } = await bonus({ amount: 10, reason: 'x' }, bearer('someone', role));
    expect(statusCode).toBe(403);
    expect(await balance()).toBe(0);
  });

  it('lets an Admin pay a bonus', async () => {
    expect((await bonus({ amount: 10, reason: 'x' }, bearer('admin', 'Admin'))).statusCode).toBe(201);
  });
});

describe('POST /bonuses/{entryId}/rescind', () => {
  it('takes the bonus back once and tells the player', async () => {
    const paid = await bonus({ amount: 200, reason: 'Promo of the week' });
    createNotification.mockReset();

    const first = await rescind(paid.body.entry.entryId, { note: 'Paid to the wrong player' });
    expect(first.statusCode).toBe(201);
    expect(first.body.entry).toMatchObject({
      kind: 'bonusRescinded', amount: -200, balanceAfter: 0, note: 'Paid to the wrong player',
      refType: 'ledgerEntry', refId: paid.body.entry.entryId,
    });
    expect(createNotification.mock.calls.map(([params]) => params.type)).toEqual(['bonus_rescinded']);

    const second = await rescind(paid.body.entry.entryId);
    expect(second.statusCode).toBe(200);
    expect(second.body.alreadyApplied).toBe(true);
    expect(await balance()).toBe(0);
  });

  it('can leave the player in debt and says so', async () => {
    const paid = await bonus({ amount: 100, reason: 'x' });
    await repos.runInTransaction(async (tx) => {
      tx.postLedgerEntry({ playerId, kind: 'purchase', amount: -80, idempotencyKey: 'spend-1' });
    });
    createNotification.mockReset();

    const { body } = await rescind(paid.body.entry.entryId);
    expect(body.balance).toBe(-80);
    expect(createNotification.mock.calls.map(([params]) => params.type)).toEqual(['bonus_rescinded', 'balance_negative']);
  });

  it('only rescinds bonuses', async () => {
    await repos.runInTransaction(async (tx) => {
      tx.postLedgerEntry({ playerId, kind: 'fine', amount: -50, idempotencyKey: 'fine-1' });
    });
    const fineEntry = await repos.ledger.getByIdempotencyKey('fine-1');
    expect((await rescind(fineEntry?.entryId ?? '')).statusCode).toBe(400);
    expect((await rescind('missing')).statusCode).toBe(404);
  });

  it('refuses a Wrestler with 403', async () => {
    const paid = await bonus({ amount: 100, reason: 'x' });
    expect((await rescind(paid.body.entry.entryId, {}, bearer('someone', 'Wrestler'))).statusCode).toBe(403);
    expect(await balance()).toBe(100);
  });
});
