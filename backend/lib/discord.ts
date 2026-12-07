import type { LeagueEvent } from './repositories/types';

/**
 * Posts to a Discord channel through a channel webhook. The URL comes from
 * `DISCORD_SIGNUPS_WEBHOOK_URL`; with none set, nothing is posted. A failed
 * post is logged and never thrown: Discord being down must not fail the
 * admin action that triggered it.
 */

const WEBHOOK_URL_RE = /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;
const POST_TIMEOUT_MS = 3000;
const DEFAULT_SITE_URL = 'https://leagueszn.jpdxsolo.com';

export type SignupsOpenEvent = Pick<LeagueEvent, 'eventId' | 'name' | 'date' | 'venue'>;

/** The webhook URL from the environment, or null when unset or malformed. */
export function signupsWebhookUrl(): string | null {
  const url = process.env.DISCORD_SIGNUPS_WEBHOOK_URL?.trim();
  if (!url) return null;
  if (!WEBHOOK_URL_RE.test(url)) {
    console.warn('DISCORD_SIGNUPS_WEBHOOK_URL is not a Discord webhook URL; skipping the post');
    return null;
  }
  return url;
}

/** The site's own origin, for links back to the event. */
function siteUrl(): string {
  const origin = process.env.ALLOWED_ORIGIN?.trim();
  return origin && origin.startsWith('https://') ? origin.replace(/\/$/, '') : DEFAULT_SITE_URL;
}

/** Stops an event name from adding Discord formatting or extra pings. */
export function escapeDiscordText(text: string): string {
  return text.replace(/([\\*_~`|>])/g, '\\$1').replace(/@/g, '@\u200b');
}

/** "Monday, December 14" from a `YYYY-MM-DD` calendar date. */
function formatEventDate(date: string): string {
  const parsed = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

/** The webhook payload announcing that an event's sign-ups are open. */
export function buildSignupsOpenMessage(event: SignupsOpenEvent): { content: string; allowed_mentions: { parse: string[] } } {
  const where = event.venue ? ` at ${escapeDiscordText(event.venue)}` : '';
  const content = [
    `@everyone Sign-ups are open for **${escapeDiscordText(event.name)}**, ${formatEventDate(event.date)}${where}!`,
    `Sign up here: ${siteUrl()}/events/${encodeURIComponent(event.eventId)}`,
  ].join('\n');
  // Discord ignores @everyone in webhook posts unless it is allowed here.
  return { content, allowed_mentions: { parse: ['everyone'] } };
}

/** Announces open sign-ups in the Discord channel. Never throws. */
export async function postSignupsOpen(event: SignupsOpenEvent): Promise<boolean> {
  const url = signupsWebhookUrl();
  if (!url) return false;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildSignupsOpenMessage(event)),
      signal: AbortSignal.timeout(POST_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error(`Discord sign-ups post failed for event ${event.eventId}: HTTP ${response.status}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error(`Discord sign-ups post failed for event ${event.eventId}:`, err);
    return false;
  }
}
