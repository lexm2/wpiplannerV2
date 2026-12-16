import { describe, it, expect } from 'vitest';
import {
  LIST,
  fillSheet,
  firstBoxFor,
  type SheetFill,
} from '../../src/services/degree/sheet/fillSheet';
import { buildSheetEntries } from '../../src/services/degree/sheet/sheetEntries';
import { writtenKey } from '../../src/services/degree/sheet/writing';
import type { SlotAccepts, TrackingSheet } from '../../src/types/trackingSheet';
import type { AppliedCourse } from '../../src/types/degree';
import {
  CS,
  REQ,
  bmeSheet,
  catalogCourse,
  csSheet,
  record,
  scheduled,
  wd,
} from './sheetFixtures';

const entriesOf = (...courses: AppliedCourse[]) =>
  buildSheetEntries(record(courses), [], null);

/** Entry code -> box key. */
const where = (fill: SheetFill): Record<string, string> =>
  Object.fromEntries(
    Object.entries(fill.placed).map(([box, entry]) => [entry.code, box]),
  );
const listed = (fill: SheetFill) => fill.list.map(e => e.code);

const cs = (code: string, ...extra: string[]) => wd(code, [REQ.cs, ...extra]);

describe('fillSheet: what Workday says', () => {
  it('puts a course in the row that names it, not a general one', () => {
    const fill = fillSheet(
      csSheet,
      entriesOf(
        wd('MA 2621', [REQ.math]),
        wd('MA 1021', [REQ.math]),
        cs('CS 2102'),
        cs('CS 3013'),
      ),
      {},
    );
    expect(where(fill)).toEqual({
      'MA 2621': CS.probability,
      'MA 1021': CS.ma1000(1),
      'CS 2102': CS.cs2000(1),
      'CS 3013': CS.systems,
    });
  });

  it('puts an advanced course in an advanced row while general ones are open', () => {
    const fill = fillSheet(
      csSheet,
      entriesOf(cs('CS 2901'), cs('CS 4901'), cs('CS 4902')),
      {},
    );
    expect(where(fill)).toEqual({
      'CS 2901': CS.cs2000(1),
      'CS 4901': CS.cs4000(1),
      'CS 4902': CS.cs4000(2),
    });
  });

  it('lists an overflowing course instead of putting it under science', () => {
    const many = ['2102', '2103', '2104', '2105', '2106', '2107', '2108'];
    const fill = fillSheet(
      csSheet,
      entriesOf(...many.map(n => cs(`CS ${n}`))),
      {},
    );
    expect(Object.keys(fill.placed)).toHaveLength(6);
    expect(listed(fill)).toEqual(['CS 2108']);
  });

  it('places gen-ed and project courses by category', () => {
    const fill = fillSheet(
      csSheet,
      entriesOf(
        wd('HU 3900', [REQ.hua]),
        wd('HU 1100', [REQ.hua]),
        wd('WPE 1020', [REQ.wpe]),
        wd('ECON 1110', [REQ.ss]),
        wd('ID 2050', [REQ.ss]),
        wd('IQP 3000', [REQ.iqp]),
        wd('CS 4999', [REQ.mqp]),
        wd('ART 1111', [REQ.free]),
      ),
      {},
    );
    expect(where(fill)).toEqual({
      'HU 3900': CS.huaSeminar,
      'HU 1100': CS.hua1,
      'WPE 1020': CS.wpe(1),
      'ECON 1110': CS.ss(1),
      'ID 2050': CS.ss(2),
      'IQP 3000': CS.iqp1,
      'CS 4999': CS.mqp(1),
      'ART 1111': CS.free(1),
    });
  });

  it('leaves a major row that prints no rule to the student', () => {
    const fill = fillSheet(bmeSheet, entriesOf(cs('BME 2001')), {});
    expect(fill.placed).toEqual({});
    expect(listed(fill)).toEqual(['BME 2001']);
  });

  it('ticks a course printed on the sheet wherever Workday counts it', () => {
    const fill = fillSheet(bmeSheet, entriesOf(wd('MA 1021', [REQ.free])), {});
    expect(where(fill)).toEqual({ 'MA 1021': 'ma-1021-or-equiv/1' });
  });

  it('lists a course Workday counts toward nothing', () => {
    const fill = fillSheet(
      csSheet,
      entriesOf(
        wd('CS 3013', [REQ.unused]),
        wd('MA 2621', [REQ.total]),
        wd('CS 1101', []),
      ),
      {},
    );
    expect(fill.placed).toEqual({});
    expect(listed(fill)).toEqual(['CS 3013', 'MA 2621', 'CS 1101']);
  });
});

describe('fillSheet: what the student did', () => {
  const base = () => entriesOf(cs('CS 3013'), cs('CS 2102'));
  const keyOf = (code: string) => base().find(e => e.code === code)!.key;

  it('puts any course in any box', () => {
    const fill = fillSheet(csSheet, base(), {
      [keyOf('CS 3013')]: CS.science(1),
    });
    expect(where(fill)).toEqual({
      'CS 3013': CS.science(1),
      'CS 2102': CS.cs2000(1),
    });
  });

  it('keeps auto-fill out of a box the student used', () => {
    const fill = fillSheet(csSheet, base(), {
      [keyOf('CS 3013')]: CS.cs2000(1),
    });
    expect(where(fill)).toEqual({
      'CS 3013': CS.cs2000(1),
      'CS 2102': CS.cs2000(2),
    });
  });

  it('keeps auto-fill out of a row the student typed in', () => {
    const fill = fillSheet(
      csSheet,
      base(),
      {},
      { [writtenKey(CS.systems, 'term')]: "A '27" },
    );
    expect(fill.placed[CS.systems]).toBeUndefined();
  });

  it('leaves a course the student took off in the list', () => {
    const fill = fillSheet(csSheet, base(), { [keyOf('CS 3013')]: LIST });
    expect(listed(fill)).toEqual(['CS 3013']);
    expect(where(fill)).toEqual({ 'CS 2102': CS.cs2000(1) });
  });

  it('ignores a placement in a box the sheet no longer has', () => {
    const fill = fillSheet(csSheet, base(), { [keyOf('CS 3013')]: 'gone/1' });
    expect(where(fill)['CS 3013']).toBe(CS.systems);
  });

  it('gives a contested box to the earlier course, whatever the order saved', () => {
    const [a, b] = [keyOf('CS 3013'), keyOf('CS 2102')];
    const one = fillSheet(csSheet, base(), {
      [a]: CS.cs2000(1),
      [b]: CS.cs2000(1),
    });
    expect(one.placed[CS.cs2000(1)].code).toBe('CS 3013');
    expect(
      fillSheet(csSheet, base(), { [b]: CS.cs2000(1), [a]: CS.cs2000(1) }),
    ).toEqual(one);
  });

  it('does not treat inherited object keys as placements', () => {
    const [entry] = entriesOf(cs('CS 3013'));
    const fill = fillSheet(csSheet, [{ ...entry, key: 'toString' }], {});
    expect(where(fill)).toEqual({ 'CS 3013': CS.systems });
  });
});

describe('fillSheet: scheduled courses', () => {
  const course = scheduled(catalogCourse('CS', '2102'));

  it('never place themselves', () => {
    const entries = buildSheetEntries(null, [course], 2026);
    expect(listed(fillSheet(csSheet, entries, {}))).toEqual(['CS 2102']);
    const placed = fillSheet(csSheet, entries, {
      [entries[0].key]: CS.free(1),
    });
    expect(where(placed)).toEqual({ 'CS 2102': CS.free(1) });
    expect(placed.list).toEqual([]);
  });

  it('keep their box once Workday lists them', () => {
    const [before] = buildSheetEntries(null, [course], 2026);
    const after = entriesOf(wd('CS 2102', [REQ.cs], { inProgress: true }));
    expect(
      where(fillSheet(csSheet, after, { [before.key]: CS.free(1) })),
    ).toEqual({ 'CS 2102': CS.free(1) });
  });
});

describe('firstBoxFor', () => {
  it('offers the best empty row, skipping filled and written ones', () => {
    const [systems, other] = entriesOf(cs('CS 3013'), cs('CS 4513'));
    const empty = fillSheet(csSheet, [], {});
    expect(firstBoxFor(csSheet, empty, {}, systems)).toBe(CS.systems);
    const taken = fillSheet(csSheet, [other], { [other.key]: CS.systems });
    expect(firstBoxFor(csSheet, taken, {}, systems)).toBe(CS.cs2000(1));
    const typed = { [writtenKey(CS.cs2000(1), 'course')]: 'CS 2102' };
    expect(firstBoxFor(csSheet, taken, typed, systems)).toBe(CS.cs2000(2));
  });

  it('still offers somewhere to a course that fits nothing', () => {
    const [entry] = entriesOf(wd('XX 1000', []));
    const empty = fillSheet(csSheet, [], {});
    expect(firstBoxFor(csSheet, empty, {}, entry)).not.toBeNull();
  });
});

/** A sheet of nothing but rules, to check the matching is maximum. */
function toySheet(rules: SlotAccepts[]): TrackingSheet {
  return {
    ...csSheet,
    boxes: rules.map((accepts, i) => ({
      key: `${i + 1}`,
      section: 'major',
      label: `${i + 1}`,
      parts: { course: [0, i * 10, 10, 10] },
      kind: 'major',
      accepts,
    })),
  };
}

describe('fillSheet: matching', () => {
  it('reshuffles placed courses when a later one has no free box', () => {
    // Taken in order, the first two fill boxes 1 and 3 and leave the last with
    // nothing; seating all three needs the first to step over to box 2.
    const sheet = toySheet([
      { courses: ['CS 1001', 'MA 1001', 'MA 1002'] },
      { courses: ['CS 1001'] },
      { courses: ['MA 1001', 'MA 1002'] },
    ]);
    const fill = fillSheet(
      sheet,
      entriesOf(cs('CS 1001'), cs('MA 1001'), cs('MA 1002')),
      {},
    );
    expect(where(fill)).toEqual({
      'CS 1001': '2',
      'MA 1001': '3',
      'MA 1002': '1',
    });
  });

  it('seats as many courses as any assignment could', () => {
    let seed = 12345;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const depts = ['CS', 'MA', 'PH'];
    const dept = () => depts[rand(3)];
    for (let trial = 0; trial < 60; trial++) {
      const rules = Array.from({ length: 2 + rand(5) }, (): SlotAccepts => {
        const kind = rand(3);
        if (kind === 0) return { courses: [`${dept()} ${1000 + rand(3)}`] };
        if (kind === 1) return { departments: [dept()] };
        return { departments: [dept()], minLevel: 1000 + rand(3) };
      });
      const entries = entriesOf(
        ...Array.from({ length: 1 + rand(6) }, (_, i) => {
          const c = cs(`${dept()} ${1000 + rand(3)}`);
          return { ...c, period: { ...c.period!, raw: `p${i}` } };
        }),
      );
      const fits = entries.map(e =>
        rules.map(r => !!fillSheet(toySheet([r]), [e], {}).placed['1']),
      );
      const best = (i: number, used: number): number => {
        if (i === entries.length) return 0;
        let top = best(i + 1, used);
        for (let s = 0; s < rules.length; s++)
          if (fits[i][s] && !(used & (1 << s)))
            top = Math.max(top, 1 + best(i + 1, used | (1 << s)));
        return top;
      };
      const { placed } = fillSheet(toySheet(rules), entries, {});
      expect(Object.keys(placed)).toHaveLength(best(0, 0));
    }
  });
});
