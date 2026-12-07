import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSignupsOpenMessage, escapeDiscordText, postSignupsOpen, signupsWebhookUrl } from '../discord';

const WEBHOOK = 'https://discord.com/api/webhooks/123456/abc-DEF_789';
const event = { eventId: 'e1', name: 'Mayhem Monday', date: '2026-12-14', venue: 'The Dome' };

describe('discord sign-ups post', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('DISCORD_SIGNUPS_WEBHOOK_URL', WEBHOOK);
    vi.stubEnv('ALLOWED_ORIGIN', 'https://leagueszn.jpdxsolo.com');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  it('builds an @everyone message with the event, date and link', () => {
    const message = buildSignupsOpenMessage(event);
    expect(message.content).toBe(
      '@everyone Sign-ups are open for **Mayhem Monday**, Monday, December 14 at The Dome!\n'
      + 'Sign up here: https://leagueszn.jpdxsolo.com/events/e1',
    );
    expect(message.allowed_mentions).toEqual({ parse: ['everyone'] });
  });

  it('escapes formatting and pings in the event name', () => {
    expect(escapeDiscordText('**Big** @here _Show_')).toBe('\\*\\*Big\\*\\* @​here \\_Show\\_');
  });

  it('posts the message to the webhook', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 204 });

    await expect(postSignupsOpen(event)).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(WEBHOOK);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(buildSignupsOpenMessage(event));
  });

  it('does nothing without a webhook URL', async () => {
    vi.stubEnv('DISCORD_SIGNUPS_WEBHOOK_URL', '');
    await expect(postSignupsOpen(event)).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a URL that is not a Discord webhook', () => {
    vi.stubEnv('DISCORD_SIGNUPS_WEBHOOK_URL', 'https://example.com/api/webhooks/1/x');
    expect(signupsWebhookUrl()).toBeNull();
  });

  it('never throws when Discord fails', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
    await expect(postSignupsOpen(event)).resolves.toBe(false);

    fetchMock.mockRejectedValueOnce(new Error('network down'));
    await expect(postSignupsOpen(event)).resolves.toBe(false);
  });
});
