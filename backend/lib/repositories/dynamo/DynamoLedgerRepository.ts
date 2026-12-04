import { dynamoDb, TableNames } from '../../dynamodb';
import {
  assertFeedCursor,
  clampLedgerPageSize,
  feedWindow,
  LEDGER_ENTRY_KINDS,
  type LedgerFeedQuery,
  type LedgerEntry,
  type LedgerIdempotencyRecord,
  type LedgerPage,
  type LedgerRepository,
} from '../ledger';

export const LEDGER_ENTRY_ID_INDEX = 'EntryIdIndex';
export const LEDGER_KIND_INDEX = 'KindIndex';

/** One query's rows, and how far down it got when it stopped early (null when it read everything). */
interface FeedSlice {
  items: LedgerEntry[];
  frontier: string | null;
}

/**
 * Merges newest-first slices into one page. A slice that stopped early has only
 * been read down to its frontier, so rows below the highest such frontier are
 * not safe to return yet: another slice may still hold newer rows down there.
 */
export function mergeFeedSlices(slices: FeedSlice[], upper: string, limit: number): LedgerPage {
  const frontiers = slices.map((slice) => slice.frontier).filter((value): value is string => value !== null);
  const cut = frontiers.length > 0 ? frontiers.sort().reverse()[0] : null;
  const safe = slices
    .flatMap((slice) => slice.items)
    .filter((entry) => entry.sortKey < upper && (cut === null || entry.sortKey >= cut))
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  const items = safe.slice(0, limit);
  let nextCursor: string | undefined;
  if (items.length < safe.length) nextCursor = items[items.length - 1].sortKey;
  else if (cut !== null) nextCursor = cut;
  return { items, ...(nextCursor && { nextCursor }) };
}

const encodeCursor = (key: Record<string, unknown> | undefined): string | undefined =>
  key ? Buffer.from(JSON.stringify(key)).toString('base64') : undefined;

/** The cursor must be a key in this player's partition, so it can't start a read in another player's rows. */
const decodeCursor = (cursor: string | undefined, playerId: string): Record<string, unknown> | undefined => {
  if (!cursor) return undefined;
  let key: unknown;
  try {
    key = JSON.parse(Buffer.from(cursor, 'base64').toString('utf-8'));
  } catch {
    throw new Error('Invalid pagination cursor');
  }
  const candidate = key as { playerId?: unknown; sortKey?: unknown } | null;
  if (!candidate || candidate.playerId !== playerId || typeof candidate.sortKey !== 'string') {
    throw new Error('Invalid pagination cursor');
  }
  return { playerId, sortKey: candidate.sortKey };
};

export class DynamoLedgerRepository implements LedgerRepository {
  async listForPlayer(playerId: string, cursor?: string, limit?: number): Promise<LedgerPage> {
    const result = await dynamoDb.query({
      TableName: TableNames.LEDGER,
      KeyConditionExpression: 'playerId = :playerId',
      ExpressionAttributeValues: { ':playerId': playerId },
      ScanIndexForward: false,
      Limit: clampLedgerPageSize(limit),
      ExclusiveStartKey: decodeCursor(cursor, playerId),
    });
    const nextCursor = encodeCursor(result.LastEvaluatedKey);
    return {
      items: (result.Items ?? []) as LedgerEntry[],
      ...(nextCursor && { nextCursor }),
    };
  }

  async getByIdempotencyKey(idempotencyKey: string): Promise<LedgerEntry | null> {
    const marker = await dynamoDb.get({
      TableName: TableNames.LEDGER_IDEMPOTENCY,
      Key: { idempotencyKey },
    });
    const record = marker.Item as LedgerIdempotencyRecord | undefined;
    if (!record) return null;
    const entry = await dynamoDb.get({
      TableName: TableNames.LEDGER,
      Key: { playerId: record.playerId, sortKey: record.sortKey },
    });
    return (entry.Item as LedgerEntry | undefined) ?? null;
  }

  async getByEntryId(entryId: string): Promise<LedgerEntry | null> {
    const result = await dynamoDb.query({
      TableName: TableNames.LEDGER,
      IndexName: LEDGER_ENTRY_ID_INDEX,
      KeyConditionExpression: 'entryId = :entryId',
      ExpressionAttributeValues: { ':entryId': entryId },
      Limit: 1,
    });
    return ((result.Items ?? [])[0] as LedgerEntry | undefined) ?? null;
  }

  async listFeed(query: LedgerFeedQuery): Promise<LedgerPage> {
    assertFeedCursor(query.cursor);
    const limit = clampLedgerPageSize(query.limit);
    const { lower, upper } = feedWindow(query);
    const kinds = query.kinds && query.kinds.length > 0 ? [...new Set(query.kinds)] : [...LEDGER_ENTRY_KINDS];
    // One more than a page, so a slice that starts on the cursor row still moves past it.
    const sliceLimit = limit + 1;

    const toSlice = (items: Record<string, unknown>[] | undefined, lastKey: Record<string, unknown> | undefined): FeedSlice => ({
      items: (items ?? []) as unknown as LedgerEntry[],
      frontier: lastKey && typeof lastKey.sortKey === 'string' ? lastKey.sortKey : null,
    });

    let slices: FeedSlice[];
    if (query.playerId) {
      const kindValues = Object.fromEntries(kinds.map((kind, index) => [`:kind${index}`, kind]));
      const filterAll = kinds.length === LEDGER_ENTRY_KINDS.length;
      const result = await dynamoDb.query({
        TableName: TableNames.LEDGER,
        KeyConditionExpression: 'playerId = :playerId AND sortKey BETWEEN :lower AND :upper',
        ...(!filterAll && {
          FilterExpression: `#kind IN (${Object.keys(kindValues).join(', ')})`,
          ExpressionAttributeNames: { '#kind': 'kind' },
        }),
        ExpressionAttributeValues: {
          ':playerId': query.playerId,
          ':lower': lower,
          ':upper': upper,
          ...(!filterAll && kindValues),
        },
        ScanIndexForward: false,
        Limit: sliceLimit,
      });
      slices = [toSlice(result.Items, result.LastEvaluatedKey)];
    } else {
      slices = await Promise.all(kinds.map(async (kind) => {
        const result = await dynamoDb.query({
          TableName: TableNames.LEDGER,
          IndexName: LEDGER_KIND_INDEX,
          KeyConditionExpression: '#kind = :kind AND sortKey BETWEEN :lower AND :upper',
          ExpressionAttributeNames: { '#kind': 'kind' },
          ExpressionAttributeValues: { ':kind': kind, ':lower': lower, ':upper': upper },
          ScanIndexForward: false,
          Limit: sliceLimit,
        });
        return toSlice(result.Items, result.LastEvaluatedKey);
      }));
    }
    return mergeFeedSlices(slices, upper, limit);
  }
}
