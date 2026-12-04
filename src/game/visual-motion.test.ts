import { describe, expect, it } from 'vitest';
import { cardPath, jailPath, newLogEntries, readRoll, rollPath, slideKeyframes } from './visual-motion';

it('slides around a board corner without crossing the center', () => {
  const path = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }];
  const frames = slideKeyframes(path);
  expect(frames.map((frame) => frame.transform)).toEqual(['translate(-20px, -10px)', 'translate(-10px, -10px)', 'translate(0px, -10px)', 'translate(0px, 0px)']);
  expect(frames.map((frame) => frame.offset)).toEqual([0, 1 / 3, 2 / 3, 1]);
});

describe('visual movement', () => {
  it('reads the two server dice and identifies utility rolls', () => {
    expect(readRoll('Bot 1 rolled 5 and 5.')).toEqual({ player: 'Bot 1', dice: [5, 5], utility: false });
    expect(readRoll('Bot 2 rolled 2 and 4 for the utility.')).toEqual({ player: 'Bot 2', dice: [2, 4], utility: true });
    expect(readRoll('Casey rolled 3 and 8.')).toBeNull();
  });
  it('follows the dice across start and stops at the authoritative position', () => {
    expect(rollPath(38, 3, [2, 3], 40)).toEqual([39, 0, 1, 2, 3]);
    expect(rollPath(1, 10, [2, 3], 40)).toEqual([]);
  });
  it('makes a full lap when the dice return a token to the same tile', () => {
    expect(rollPath(3, 3, [6, 6], 12)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 0, 1, 2, 3]);
  });

  it('detects new events when the server truncates the log', () => {
    expect(newLogEntries(['a', 'b', 'c'], ['b', 'c', 'd'])).toEqual(['d']);
    expect(newLogEntries(['a', 'b'], ['a', 'b'])).toEqual([]);
  });

  it('returns along the perimeter to jail without wrapping past Start', () => {
    const path = jailPath(30, 10);
    expect(path).toHaveLength(20);
    expect(path.slice(0, 3)).toEqual([29, 28, 27]);
    expect(path.at(-1)).toBe(10);
    expect(jailPath(39, 10)).not.toContain(0);
  });

  it('reaches jail directly from either side', () => {
    expect(jailPath(17, 10)).toEqual([16, 15, 14, 13, 12, 11, 10]);
    expect(jailPath(7, 10)).toEqual([8, 9, 10]);
    expect(jailPath(10, 10)).toEqual([]);
  });

  it('follows card movement in the right direction without inventing jail jumps', () => {
    expect(cardPath(1, 38, 40, { type: 'move-by', spaces: -3 })).toEqual([0, 39, 38]);
    expect(cardPath(38, 2, 40, { type: 'move-to' })).toEqual([39, 0, 1, 2]);
    expect(cardPath(1, 10, 40, { type: 'go-to-jail' })).toEqual([]);
    expect(cardPath(1, 5, 40, { type: 'move-by', spaces: -3 })).toEqual([]);
  });
});
