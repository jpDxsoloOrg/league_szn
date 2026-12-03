import { APIGatewayProxyHandler } from 'aws-lambda';
import { v4 as uuidv4 } from 'uuid';
import { getAuthContext, requireRole } from '../../lib/auth';
import {
  BONUS_MAX_AMOUNT,
  BONUS_REASON_MAX_LENGTH,
  BONUS_REQUEST_ID_MAX_LENGTH,
  bonusKey,
  bonusRescindKey,
} from '../../lib/bonuses';
import { formatMoney, notifyIfWentIntoDebt } from '../../lib/fines';
import { createNotification } from '../../lib/notifications';
import { parseBody } from '../../lib/parseBody';
import { getRepositories } from '../../lib/repositories';
import { ConcurrencyError, NotFoundError } from '../../lib/repositories/errors';
import { DuplicatePostingError, type LedgerEntry, type LedgerRef } from '../../lib/repositories/ledger';
import { badRequest, conflict, created, notFound, serverError, success } from '../../lib/response';

interface IssueBonusBody {
  amount?: unknown;
  reason?: unknown;
  matchId?: unknown;
  /** Optional client-generated id; resending the same id never pays twice. */
  requestId?: unknown;
}

interface RescindBonusBody {
  note?: unknown;
}

export interface BonusResult {
  /** The `bonus` entry (positive amount). */
  entry: LedgerEntry;
  balance: number;
  /** True when this requestId was already posted; nothing new was written. */
  alreadyApplied: boolean;
}

export interface RescindBonusResult {
  /** The `bonusRescinded` entry (negative amount). */
  entry: LedgerEntry;
  /** The bonus it takes back. */
  bonus: LedgerEntry;
  balance: number;
  /** True when this bonus was already rescinded; nothing new was written. */
  alreadyApplied: boolean;
}

const optionalText = (value: unknown, max: number): string | undefined | { error: string } => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') return { error: 'must be text' };
  const trimmed = value.trim();
  if (trimmed.length > max) return { error: `must be at most ${max} characters` };
  return trimmed === '' ? undefined : trimmed;
};

/**
 * POST /players/{playerId}/bonuses (GM). Pays the player one `bonus` entry of
 * `amount`, with a `reason` the player sees. Optionally tied to a match.
 */
export const issueBonusHandler: APIGatewayProxyHandler = async (event) => {
  const denied = requireRole(event, 'Admin', 'Moderator');
  if (denied) return denied;

  try {
    const playerId = event.pathParameters?.playerId;
    if (!playerId) return badRequest('Player ID is required');

    const { data: body, error: parseError } = parseBody<IssueBonusBody>(event);
    if (parseError) return parseError;
    const { amount, matchId, requestId } = body;

    const reason = optionalText(body.reason, BONUS_REASON_MAX_LENGTH);
    if (typeof reason === 'object') return badRequest(`reason ${reason.error}`);
    if (!reason) return badRequest('A bonus needs a reason');
    if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0 || amount > BONUS_MAX_AMOUNT) {
      return badRequest(`amount must be a whole number from 1 to ${BONUS_MAX_AMOUNT}`);
    }
    if (matchId !== undefined && (typeof matchId !== 'string' || matchId.trim() === '')) {
      return badRequest('matchId must be a match id');
    }
    if (requestId !== undefined && (
      typeof requestId !== 'string' || requestId.trim() === '' || requestId.length > BONUS_REQUEST_ID_MAX_LENGTH
    )) {
      return badRequest(`requestId must be 1-${BONUS_REQUEST_ID_MAX_LENGTH} characters`);
    }

    const {
      roster: { players },
      competition: { matches },
      user: { siteConfig },
      ledger,
      runInTransaction,
    } = getRepositories();

    const player = await players.findById(playerId);
    if (!player) return notFound('Player not found');
    let ref: LedgerRef | undefined;
    if (typeof matchId === 'string') {
      if (!(await matches.findById(matchId))) return notFound('Match not found');
      ref = { type: 'match', id: matchId };
    }

    const idempotencyKey = bonusKey(playerId, typeof requestId === 'string' ? requestId : uuidv4());
    const actorUserId = getAuthContext(event).sub || undefined;

    try {
      await runInTransaction(async (tx) => {
        tx.postLedgerEntry({
          playerId,
          kind: 'bonus',
          amount,
          idempotencyKey,
          note: reason,
          ...(ref && { ref }),
          ...(actorUserId && { actorUserId }),
        });
      });
    } catch (err) {
      if (err instanceof NotFoundError) return notFound('Player not found');
      if (err instanceof ConcurrencyError) return conflict('The balance changed while saving. Try again.');
      if (!(err instanceof DuplicatePostingError)) throw err;
      const existing = await ledger.getByIdempotencyKey(idempotencyKey);
      if (!existing) throw err;
      const current = await players.findById(playerId);
      const result: BonusResult = { entry: existing, balance: current?.balance ?? 0, alreadyApplied: true };
      return success(result);
    }

    const entry = await ledger.getByIdempotencyKey(idempotencyKey);
    if (!entry) throw new Error(`Ledger entry ${idempotencyKey} missing after commit`);

    if (player.userId) {
      const settings = await siteConfig.getEconomySettings();
      await createNotification({
        userId: player.userId,
        type: 'bonus_issued',
        message: `You were paid a bonus of ${formatMoney(amount, settings.currencySymbol)}: ${reason}`,
        sourceId: entry.entryId,
        sourceType: 'economy',
      });
    }

    const result: BonusResult = { entry, balance: entry.balanceAfter, alreadyApplied: false };
    return created(result);
  } catch (err) {
    console.error('Error issuing bonus:', err);
    return serverError('Failed to issue bonus');
  }
};

/**
 * POST /bonuses/{entryId}/rescind (GM). Takes a bonus back with one
 * `bonusRescinded` entry. A bonus is taken back at most once.
 */
export const rescindBonusHandler: APIGatewayProxyHandler = async (event) => {
  const denied = requireRole(event, 'Admin', 'Moderator');
  if (denied) return denied;

  try {
    const entryId = event.pathParameters?.entryId;
    if (!entryId) return badRequest('Entry ID is required');

    // The body is optional here: `{ note? }` only.
    let body: RescindBonusBody = {};
    if (event.body) {
      const parsed = parseBody<RescindBonusBody>(event);
      if (parsed.error) return parsed.error;
      body = parsed.data;
    }
    const note = optionalText(body.note, BONUS_REASON_MAX_LENGTH);
    if (typeof note === 'object') return badRequest(`note ${note.error}`);

    const { roster: { players }, user: { siteConfig }, ledger, runInTransaction } = getRepositories();
    const bonus = await ledger.getByEntryId(entryId);
    if (!bonus) return notFound('Bonus not found');
    if (bonus.kind !== 'bonus') return badRequest('Only a bonus can be rescinded here');

    const idempotencyKey = bonusRescindKey(bonus.entryId);
    const actorUserId = getAuthContext(event).sub || undefined;

    const alreadyRescinded = async (): Promise<RescindBonusResult | null> => {
      const existing = await ledger.getByIdempotencyKey(idempotencyKey);
      if (!existing) return null;
      const current = await players.findById(bonus.playerId);
      return { entry: existing, bonus, balance: current?.balance ?? 0, alreadyApplied: true };
    };

    const previous = await alreadyRescinded();
    if (previous) return success(previous);

    try {
      await runInTransaction(async (tx) => {
        tx.postLedgerEntry({
          playerId: bonus.playerId,
          kind: 'bonusRescinded',
          amount: -bonus.amount,
          idempotencyKey,
          ref: { type: 'ledgerEntry', id: bonus.entryId },
          note: note ?? 'Bonus rescinded',
          ...(actorUserId && { actorUserId }),
        });
      });
    } catch (err) {
      if (err instanceof NotFoundError) return notFound('Player not found');
      if (err instanceof ConcurrencyError) return conflict('The balance changed while saving. Try again.');
      if (!(err instanceof DuplicatePostingError)) throw err;
      const raced = await alreadyRescinded();
      if (!raced) throw err;
      return success(raced);
    }

    const entry = await ledger.getByIdempotencyKey(idempotencyKey);
    if (!entry) throw new Error(`Ledger entry ${idempotencyKey} missing after commit`);

    const [player, settings] = await Promise.all([
      players.findById(bonus.playerId),
      siteConfig.getEconomySettings(),
    ]);
    if (player?.userId) {
      await createNotification({
        userId: player.userId,
        type: 'bonus_rescinded',
        message: `A bonus of ${formatMoney(bonus.amount, settings.currencySymbol)} was taken back.`,
        sourceId: entry.entryId,
        sourceType: 'economy',
      });
      await notifyIfWentIntoDebt(player.userId, entry, settings.currencySymbol);
    }

    const result: RescindBonusResult = { entry, bonus, balance: entry.balanceAfter, alreadyApplied: false };
    return created(result);
  } catch (err) {
    console.error('Error rescinding bonus:', err);
    return serverError('Failed to rescind bonus');
  }
};
