import { describe, expect, it } from 'vitest';
import { cardPath, newLogEntries, rollPath, slideKeyframes } from './visual-motion';

it('slides around a board corner without crossing the center', () => {
  const path = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }];
  const frames = slideKeyframes(path);
  expect(frames.map((frame) => frame.transform)).toEqual(['translate(-20px, -10px)', 'translate(-10px, -10px)', 'translate(0px, -10px)', 'translate(0px, 0px)']);
  expect(frames.map((frame) => frame.offset)).toEqual([0, 1 / 3, 2 / 3, 1]);
});

describe('visual movement', () => {
  it('follows the dice across start and stops at the authoritative position', () => {
    expect(rollPath(38, 3, [2, 3], 40)).toEqual([39, 0, 1, 2, 3]);
    expect(rollPath(1, 10, [2, 3], 40)).toEqual([]);
  });

  it('detects new events when the server truncates the log', () => {
    expect(newLogEntries(['a', 'b', 'c'], ['b', 'c', 'd'])).toEqual(['d']);
    expect(newLogEntries(['a', 'b'], ['a', 'b'])).toEqual([]);
  });

  it('follows card movement in the right direction without inventing jail jumps', () => {
    expect(cardPath(1, 38, 40, { type: 'move-by', spaces: -3 })).toEqual([0, 39, 38]);
    expect(cardPath(38, 2, 40, { type: 'move-to' })).toEqual([39, 0, 1, 2]);
    expect(cardPath(1, 10, 40, { type: 'go-to-jail' })).toEqual([]);
    expect(cardPath(1, 5, 40, { type: 'move-by', spaces: -3 })).toEqual([]);
  });
});
