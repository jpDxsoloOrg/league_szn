/** Twitch login rule: 4-25 characters of [A-Za-z0-9_]. */
const TWITCH_CHANNEL_RE = /^[A-Za-z0-9_]{4,25}$/;

/** A channel link such as https://www.twitch.tv/name, twitch.tv/name/ or m.twitch.tv/name?ref=x. */
const TWITCH_CHANNEL_URL_RE = /^(?:https?:\/\/)?(?:(?:www|m)\.)?twitch\.tv\/([^/?#\s]+)\/?(?:[?#].*)?$/i;

export function isTwitchChannel(channel: string): boolean {
  return TWITCH_CHANNEL_RE.test(channel);
}

/**
 * Reads what a GM typed or pasted: a bare login, "@login", or a channel link.
 * Returns the lowercase login, or null when no valid login is in it.
 */
export function parseTwitchChannel(input: string): string | null {
  const trimmed = input.trim().replace(/^@/, '');
  const login = TWITCH_CHANNEL_URL_RE.exec(trimmed)?.[1] ?? trimmed;
  return TWITCH_CHANNEL_RE.test(login) ? login.toLowerCase() : null;
}

export function twitchChannelUrl(channel: string): string {
  return `https://www.twitch.tv/${channel}`;
}

/**
 * Twitch refuses the embed unless `parent` names the embedding host, so the
 * current hostname covers prod, dev and localhost alike.
 */
export function twitchPlayerUrl(channel: string, parentHost: string): string {
  const params = new URLSearchParams({ channel, parent: parentHost, autoplay: 'true' });
  return `https://player.twitch.tv/?${params.toString()}`;
}
