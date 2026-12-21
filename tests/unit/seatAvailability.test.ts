// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it } from 'vitest';
import SeatAvailability from '../../src/svelte/ui/SeatAvailability.svelte';
import { scheduled, catalogCourse } from './sheetFixtures';

/** What a 20-seat section with this many seats left shows. */
function shown(seatsAvailable: number) {
  const section = scheduled(catalogCourse('CS', '1101')).selected.lecture!;
  const component = mount(SeatAvailability, {
    target: document.body,
    props: { section: { ...section, seats: 20, seatsAvailable } },
  });
  flushSync();
  const root = document.querySelector('.availability')!;
  const result = {
    summary: root
      .querySelector('strong')!
      .textContent.replace(/\s+/g, ' ')
      .trim(),
    full: root.getAttribute('data-full'),
    taken: root.querySelector('meter')!.getAttribute('value'),
  };
  void unmount(component);
  return result;
}

it.each([
  [5, { summary: '5 seats open', full: 'false', taken: '15' }],
  [1, { summary: '1 seat open', full: 'false', taken: '19' }],
  [0, { summary: 'Full', full: 'true', taken: '20' }],
  [-1, { summary: 'Full', full: 'true', taken: '20' }],
])('a section with %i seats left', (seatsAvailable, expected) => {
  expect(shown(seatsAvailable)).toEqual(expected);
});
