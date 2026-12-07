import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { APIGatewayProxyEvent, Context, Callback } from 'aws-lambda';

// ─── Mocks ───────────────────────────────────────────────────────────

const { mockGet, mockUpdate, mockPostSignupsOpen } = vi.hoisted(() => ({
  mockGet: vi.fn(),
  mockUpdate: vi.fn(),
  mockPostSignupsOpen: vi.fn(),
}));

vi.mock('../../../lib/discord', () => ({ postSignupsOpen: mockPostSignupsOpen }));

vi.mock('../../../lib/dynamodb', () => ({
  dynamoDb: {
    get: mockGet, put: vi.fn(), scan: vi.fn(), query: vi.fn(),
    update: mockUpdate, delete: vi.fn(), scanAll: vi.fn(), queryAll: vi.fn(),
  },
  TableNames: { EVENTS: 'Events' },
}));

import { handler as updateEvent } from '../updateEvent';

// ─── Helpers ─────────────────────────────────────────────────────────

const ctx = {} as Context;
const cb: Callback = () => {};

function makeEvent(overrides: Partial<APIGatewayProxyEvent> = {}): APIGatewayProxyEvent {
  return {
    body: null, headers: {}, multiValueHeaders: {}, httpMethod: 'PUT',
    isBase64Encoded: false, path: '/', pathParameters: null,
    queryStringParameters: null, multiValueQueryStringParameters: null,
    stageVariables: null, resource: '',
    requestContext: { authorizer: {} } as any, ...overrides,
  };
}

// ─── Tests ───────────────────────────────────────────────────────────

describe('updateEvent', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns 400 when eventId path parameter is missing', async () => {
    const event = makeEvent({ pathParameters: null, body: JSON.stringify({ name: 'X' }) });
    const result = await updateEvent(event, ctx, cb);

    expect(result!.statusCode).toBe(400);
    expect(JSON.parse(result!.body).message).toBe('Event ID is required');
  });

  it('returns 400 when request body is missing', async () => {
    const event = makeEvent({ pathParameters: { eventId: 'e1' }, body: null });
    const result = await updateEvent(event, ctx, cb);

    expect(result!.statusCode).toBe(400);
    expect(JSON.parse(result!.body).message).toBe('Request body is required');
  });

  it('returns 400 for invalid JSON body', async () => {
    const event = makeEvent({ pathParameters: { eventId: 'e1' }, body: '{invalid' });
    const result = await updateEvent(event, ctx, cb);

    expect(result!.statusCode).toBe(400);
    expect(JSON.parse(result!.body).message).toBe('Invalid JSON in request body');
  });

  it('returns 404 when event does not exist', async () => {
    mockGet.mockResolvedValue({ Item: undefined });
    const event = makeEvent({
      pathParameters: { eventId: 'nonexistent' },
      body: JSON.stringify({ name: 'Updated' }),
    });
    const result = await updateEvent(event, ctx, cb);

    expect(result!.statusCode).toBe(404);
    expect(JSON.parse(result!.body).message).toBe('Event not found');
  });

  it('returns 400 for invalid eventType', async () => {
    mockGet.mockResolvedValue({ Item: { eventId: 'e1' } });
    const event = makeEvent({
      pathParameters: { eventId: 'e1' },
      body: JSON.stringify({ eventType: 'invalid' }),
    });
    const result = await updateEvent(event, ctx, cb);

    expect(result!.statusCode).toBe(400);
    expect(JSON.parse(result!.body).message).toBe('eventType must be one of: ppv, weekly, special, house');
  });

  it('returns 400 for invalid status', async () => {
    mockGet.mockResolvedValue({ Item: { eventId: 'e1' } });
    const event = makeEvent({
      pathParameters: { eventId: 'e1' },
      body: JSON.stringify({ status: 'invalid-status' }),
    });
    const result = await updateEvent(event, ctx, cb);

    expect(result!.statusCode).toBe(400);
    expect(JSON.parse(result!.body).message).toBe(
      'status must be one of: upcoming, in-progress, completed, cancelled'
    );
  });

  it('returns 400 when no valid fields to update', async () => {
    mockGet.mockResolvedValue({ Item: { eventId: 'e1' } });
    const event = makeEvent({
      pathParameters: { eventId: 'e1' },
      body: JSON.stringify({}),
    });
    const result = await updateEvent(event, ctx, cb);

    expect(result!.statusCode).toBe(400);
    expect(JSON.parse(result!.body).message).toBe('No valid fields to update');
  });

  it('updates event name and returns updated attributes', async () => {
    mockGet.mockResolvedValue({ Item: { eventId: 'e1', name: 'Old' } });
    mockUpdate.mockResolvedValue({
      Attributes: { eventId: 'e1', name: 'New Name' },
    });
    const event = makeEvent({
      pathParameters: { eventId: 'e1' },
      body: JSON.stringify({ name: 'New Name' }),
    });

    const result = await updateEvent(event, ctx, cb);

    expect(result!.statusCode).toBe(200);
    expect(JSON.parse(result!.body).name).toBe('New Name');
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ Key: { eventId: 'e1' }, ReturnValues: 'ALL_NEW' })
    );
  });

  it('updates multiple fields at once including updatedAt', async () => {
    mockGet.mockResolvedValue({ Item: { eventId: 'e1' } });
    mockUpdate.mockResolvedValue({
      Attributes: { eventId: 'e1', name: 'Updated', venue: 'Arena', status: 'in-progress' },
    });
    const event = makeEvent({
      pathParameters: { eventId: 'e1' },
      body: JSON.stringify({
        name: 'Updated', venue: 'Arena', status: 'in-progress',
        attendance: 50000, rating: 4.5,
      }),
    });

    const result = await updateEvent(event, ctx, cb);

    expect(result!.statusCode).toBe(200);
    const call = mockUpdate.mock.calls[0][0];
    expect(call.UpdateExpression).toContain('#name = :name');
    expect(call.UpdateExpression).toContain('#venue = :venue');
    expect(call.UpdateExpression).toContain('#status = :status');
    expect(call.UpdateExpression).toContain('#attendance = :attendance');
    expect(call.UpdateExpression).toContain('#rating = :rating');
    expect(call.UpdateExpression).toContain('#updatedAt = :updatedAt');
  });

  it('updates matchCards array', async () => {
    mockGet.mockResolvedValue({ Item: { eventId: 'e1' } });
    const matchCards = [
      { position: 1, matchId: 'm1', designation: 'Main Event' },
      { position: 2, matchId: 'm2', designation: 'Co-Main' },
    ];
    mockUpdate.mockResolvedValue({ Attributes: { eventId: 'e1', matchCards } });
    const event = makeEvent({
      pathParameters: { eventId: 'e1' },
      body: JSON.stringify({ matchCards }),
    });

    const result = await updateEvent(event, ctx, cb);

    expect(result!.statusCode).toBe(200);
    expect(mockUpdate.mock.calls[0][0].ExpressionAttributeValues[':matchCards']).toEqual(matchCards);
  });

  it('accepts all valid status values', async () => {
    for (const status of ['upcoming', 'in-progress', 'completed', 'cancelled']) {
      vi.clearAllMocks();
      mockGet.mockResolvedValue({ Item: { eventId: 'e1' } });
      mockUpdate.mockResolvedValue({ Attributes: { eventId: 'e1', status } });
      const event = makeEvent({
        pathParameters: { eventId: 'e1' },
        body: JSON.stringify({ status }),
      });
      const result = await updateEvent(event, ctx, cb);
      expect(result!.statusCode).toBe(200);
    }
  });

  it('trims a venue edit before persisting it', async () => {
    mockGet.mockResolvedValue({ Item: { eventId: 'e1' } });
    mockUpdate.mockResolvedValue({ Attributes: { eventId: 'e1', venue: 'Tokyo Dome, Tokyo' } });
    const event = makeEvent({
      pathParameters: { eventId: 'e1' },
      body: JSON.stringify({ venue: '  Tokyo Dome, Tokyo  ' }),
    });

    const result = await updateEvent(event, ctx, cb);

    expect(result!.statusCode).toBe(200);
    expect(JSON.parse(result!.body).venue).toBe('Tokyo Dome, Tokyo');
    const values = mockUpdate.mock.calls[0][0].ExpressionAttributeValues;
    expect(Object.values(values)).toContain('Tokyo Dome, Tokyo');
  });

  it('accepts an empty venue to clear the location', async () => {
    mockGet.mockResolvedValue({ Item: { eventId: 'e1', venue: 'Old Arena' } });
    mockUpdate.mockResolvedValue({ Attributes: { eventId: 'e1', venue: '' } });
    const event = makeEvent({
      pathParameters: { eventId: 'e1' },
      body: JSON.stringify({ venue: '' }),
    });

    const result = await updateEvent(event, ctx, cb);

    expect(result!.statusCode).toBe(200);
    expect(JSON.parse(result!.body).venue).toBe('');
  });

  it('returns 400 when venue is not a string', async () => {
    mockGet.mockResolvedValue({ Item: { eventId: 'e1' } });
    const event = makeEvent({
      pathParameters: { eventId: 'e1' },
      body: JSON.stringify({ venue: 42 }),
    });

    const result = await updateEvent(event, ctx, cb);

    expect(result!.statusCode).toBe(400);
    expect(JSON.parse(result!.body).message).toBe('venue must be a string');
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('returns 500 when DynamoDB update fails', async () => {
    mockGet.mockResolvedValue({ Item: { eventId: 'e1' } });
    mockUpdate.mockRejectedValue(new Error('DynamoDB error'));
    const event = makeEvent({
      pathParameters: { eventId: 'e1' },
      body: JSON.stringify({ name: 'Updated' }),
    });

    const result = await updateEvent(event, ctx, cb);

    expect(result!.statusCode).toBe(500);
    expect(JSON.parse(result!.body).message).toBe('Failed to update event');
  });

  describe('expectedMatchCards', () => {
    const cards = [{ position: 1, matchId: 'm1', designation: 'opener' }];
    const reordered = [{ position: 1, matchId: 'm2', designation: 'opener' }];
    const putCards = (body: Record<string, unknown>) => makeEvent({
      pathParameters: { eventId: 'e1' },
      body: JSON.stringify(body),
    });

    beforeEach(() => mockGet.mockResolvedValue({ Item: { eventId: 'e1', matchCards: cards } }));

    it('makes the write conditional on the list the client edited', async () => {
      mockUpdate.mockResolvedValue({ Attributes: { eventId: 'e1', matchCards: reordered } });

      const result = await updateEvent(putCards({ matchCards: reordered, expectedMatchCards: cards }), ctx, cb);

      expect(result!.statusCode).toBe(200);
      const params = mockUpdate.mock.calls[0][0];
      expect(params.ConditionExpression).toBe('attribute_exists(eventId) AND matchCards = :expectedMatchCards');
      expect(params.ExpressionAttributeValues[':expectedMatchCards']).toEqual(cards);
    });

    it('returns 409 when the stored list has changed', async () => {
      mockUpdate.mockRejectedValue(Object.assign(new Error('failed'), { name: 'ConditionalCheckFailedException' }));

      const result = await updateEvent(putCards({ matchCards: reordered, expectedMatchCards: cards }), ctx, cb);

      expect(result!.statusCode).toBe(409);
    });

    it('still returns 404 for a failed condition on an unconditional write', async () => {
      mockUpdate.mockRejectedValue(Object.assign(new Error('failed'), { name: 'ConditionalCheckFailedException' }));

      const result = await updateEvent(putCards({ matchCards: reordered }), ctx, cb);

      expect(result!.statusCode).toBe(404);
    });

    it('rejects an expected list that is not an array', async () => {
      const result = await updateEvent(putCards({ matchCards: reordered, expectedMatchCards: 'x' }), ctx, cb);

      expect(result!.statusCode).toBe(400);
      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });

  describe('opening sign-ups', () => {
    const base = { eventId: 'e1', name: 'Mayhem Monday', date: '2026-12-14', status: 'upcoming' };
    const openSignups = () => updateEvent(
      makeEvent({ pathParameters: { eventId: 'e1' }, body: JSON.stringify({ checkInsLocked: false }) }),
      ctx,
      cb,
    );

    it('posts to Discord when a locked upcoming event is opened', async () => {
      mockGet.mockResolvedValue({ Item: { ...base, checkInsLocked: true } });
      mockUpdate.mockResolvedValue({ Attributes: { ...base, checkInsLocked: false } });

      const result = await openSignups();

      expect(result!.statusCode).toBe(200);
      expect(mockPostSignupsOpen).toHaveBeenCalledWith(expect.objectContaining({ eventId: 'e1', name: 'Mayhem Monday' }));
    });

    it('does not post when sign-ups were already open', async () => {
      mockGet.mockResolvedValue({ Item: { ...base } });
      mockUpdate.mockResolvedValue({ Attributes: { ...base, checkInsLocked: false } });

      await openSignups();

      expect(mockPostSignupsOpen).not.toHaveBeenCalled();
    });

    it('does not post for an event that is no longer upcoming', async () => {
      mockGet.mockResolvedValue({ Item: { ...base, status: 'completed', checkInsLocked: true } });
      mockUpdate.mockResolvedValue({ Attributes: { ...base, status: 'completed', checkInsLocked: false } });

      await openSignups();

      expect(mockPostSignupsOpen).not.toHaveBeenCalled();
    });

    it('does not post when sign-ups are locked', async () => {
      mockGet.mockResolvedValue({ Item: { ...base } });
      mockUpdate.mockResolvedValue({ Attributes: { ...base, checkInsLocked: true } });

      await updateEvent(
        makeEvent({ pathParameters: { eventId: 'e1' }, body: JSON.stringify({ checkInsLocked: true }) }),
        ctx,
        cb,
      );

      expect(mockPostSignupsOpen).not.toHaveBeenCalled();
    });
  });
});
