import { describe, it, expect } from 'vitest';
import {
  applyMove,
  withoutPin,
} from '../../src/services/degree/sheet/placement';

const sched = { key: 'sc:a', source: 'schedule' as const };
const sched2 = { key: 'sc:b', source: 'schedule' as const };
const done = { key: 'wd:x', source: 'completed' as const };
const done2 = { key: 'wd:y', source: 'in_progress' as const };

describe('applyMove', () => {
  it('pins an entry dropped on an empty slot', () => {
    expect(applyMove({}, { entry: sched, from: null, to: '5' })).toEqual({
      'sc:a': '5',
    });
  });

  it('moves a pinned entry between empty slots', () => {
    expect(
      applyMove({ 'sc:a': '5' }, { entry: sched, from: '5', to: '9' }),
    ).toEqual({ 'sc:a': '9' });
  });

  it('swaps with the occupant, which takes the slot the entry left', () => {
    const pins = applyMove(
      { 'sc:a': '5' },
      { entry: sched, from: '5', to: '9', occupant: done },
    );
    expect(pins).toEqual({ 'sc:a': '9', 'wd:x': '5' });
  });

  it('sends a scheduled occupant to the rail when the entry came from the rail', () => {
    const pins = applyMove(
      { 'sc:b': '9' },
      { entry: sched, from: null, to: '9', occupant: sched2 },
    );
    expect(pins).toEqual({ 'sc:a': '9' });
  });

  it('pins a transcript occupant to the rail when the entry came from the rail', () => {
    const pins = applyMove(
      {},
      { entry: sched, from: null, to: '9', occupant: done },
    );
    expect(pins).toEqual({ 'sc:a': '9', 'wd:x': 'rail' });
  });

  it('removes the pin of a scheduled entry dropped on the rail', () => {
    expect(
      applyMove(
        { 'sc:a': '5', 'sc:b': '6' },
        { entry: sched, from: '5', to: 'rail' },
      ),
    ).toEqual({ 'sc:b': '6' });
  });

  it('pins a transcript entry dropped on the rail to the rail', () => {
    expect(applyMove({}, { entry: done, from: '5', to: 'rail' })).toEqual({
      'wd:x': 'rail',
    });
  });

  it('lets a transcript entry pinned to the rail go back to a slot', () => {
    expect(
      applyMove({ 'wd:x': 'rail' }, { entry: done, from: null, to: '5' }),
    ).toEqual({ 'wd:x': '5' });
  });

  it('swaps two transcript entries by pinning both', () => {
    expect(
      applyMove({}, { entry: done, from: '1', to: '2', occupant: done2 }),
    ).toEqual({ 'wd:x': '2', 'wd:y': '1' });
  });

  it('changes nothing when dropped where it already is', () => {
    const pins = { 'sc:a': '5' };
    expect(
      applyMove(pins, { entry: sched, from: '5', to: '5', occupant: sched }),
    ).toBe(pins);
  });

  it('changes nothing when a rail entry is dropped on the rail', () => {
    const pins = {};
    expect(applyMove(pins, { entry: sched, from: null, to: 'rail' })).toBe(
      pins,
    );
  });

  it('does not modify the pins it is given', () => {
    const pins = { 'sc:a': '5' };
    applyMove(pins, { entry: sched, from: '5', to: '9', occupant: done });
    expect(pins).toEqual({ 'sc:a': '5' });
  });
});

describe('withoutPin', () => {
  it('drops one pin and leaves the rest', () => {
    expect(withoutPin({ a: '1', b: '2' }, 'a')).toEqual({ b: '2' });
  });
  it('returns the same object when there is no such pin', () => {
    const pins = { a: '1' };
    expect(withoutPin(pins, 'z')).toBe(pins);
  });
});
