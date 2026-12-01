import { describe, expect, it } from 'vitest';
import { newLogEntries, rollPath } from './visual-motion';

describe('visual movement', () => {
  it('follows the dice across start and stops at the authoritative position', () => {
    expect(rollPath(38, 3, [2, 3], 40)).toEqual([39, 0, 1, 2, 3]);
    expect(rollPath(1, 10, [2, 3], 40)).toEqual([]);
  });

  it('detects new events when the server truncates the log', () => {
    expect(newLogEntries(['a', 'b', 'c'], ['b', 'c', 'd'])).toEqual(['d']);
    expect(newLogEntries(['a', 'b'], ['a', 'b'])).toEqual([]);
  });
});
