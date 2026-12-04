import { describe, it, expect } from 'vitest';
import { parseTwitchChannel } from '../twitch';

describe('parseTwitchChannel', () => {
  it.each([
    ['royszn__', 'royszn__'],
    ['  RoySzn__ ', 'royszn__'],
    ['@royszn__', 'royszn__'],
    ['twitch.tv/royszn__', 'royszn__'],
    ['https://www.twitch.tv/royszn__', 'royszn__'],
    ['https://m.twitch.tv/royszn__/', 'royszn__'],
    ['twitch.tv/royszn__?ref=home', 'royszn__'],
  ])('reads %j as %j', (input, login) => {
    expect(parseTwitchChannel(input)).toBe(login);
  });

  it.each(['', 'abc', 'has space', 'twitch.tv/', 'twitch.tv/royszn__/videos', 'youtube.com/royszn__'])(
    'rejects %j',
    (input) => {
      expect(parseTwitchChannel(input)).toBeNull();
    },
  );
});
