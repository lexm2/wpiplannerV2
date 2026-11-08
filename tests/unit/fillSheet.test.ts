import { describe, it, expect } from 'vitest';
import {
  RAIL,
  fillSheet,
  type SheetFill,
} from '../../src/services/degree/sheet/fillSheet';
import { buildSheetEntries } from '../../src/services/degree/sheet/sheetEntries';
import type {
  SheetSection,
  SheetSlot,
  TrackingSheet,
} from '../../src/types/trackingSheet';
import type { AppliedCourse } from '../../src/types/degree';
import {
  REQ,
  businessSheet,
  catalogCourse,
  csSheet,
  record,
  scheduled,
  wd,
} from './sheetFixtures';

const entriesOf = (...courses: AppliedCourse[]) =>
  buildSheetEntries(record(courses), [], null);

/** Entry code -> slot key. */
function where(fill: SheetFill): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [slot, { entry }] of Object.entries(fill.placed))
    out[entry.code] = slot;
  return out;
}
const railed = (fill: SheetFill) =>
  Object.fromEntries(fill.rail.map(r => [r.entry.code, r.reason]));

const cs = (code: string, ...extra: string[]) => wd(code, [REQ.cs, ...extra]);

describe('fillSheet: Workday evidence on the CS sheet', () => {
  it('puts MA 2621 in its own slot, not a general MA slot', () => {
    const fill = fillSheet(
      csSheet,
      entriesOf(wd('MA 2621', [REQ.math]), wd('MA 1021', [REQ.math])),
      {},
    );
    expect(where(fill)).toEqual({ 'MA 2621': '39', 'MA 1021': '34' });
  });

  it('puts CS 3013 in SYSTEMS, not "CS 2000 or higher"', () => {
    const fill = fillSheet(csSheet, entriesOf(cs('CS 3013')), {});
    expect(where(fill)).toEqual({ 'CS 3013': '22' });
    expect(fill.placed['22'].by).toBe('auto');
  });

  it('takes a specific slot even when it arrives after general courses', () => {
    const fill = fillSheet(
      csSheet,
      entriesOf(cs('CS 2102'), cs('CS 2103'), cs('CS 3013')),
      {},
    );
    expect(where(fill)).toMatchObject({
      'CS 2102': '17',
      'CS 2103': '18',
      'CS 3013': '22',
    });
  });

  it('sends a sixth CS 2000+ course to the next free CS slot that fits', () => {
    const five = ['2102', '2103', '2104', '2105', '2106'].map(n =>
      cs(`CS ${n}`),
    );
    const sixth = fillSheet(csSheet, entriesOf(...five, cs('CS 2107')), {});
    expect(where(sixth)['CS 2107']).toBe('16');

    const upper = fillSheet(csSheet, entriesOf(...five, cs('CS 4999')), {});
    expect(where(upper)['CS 4999']).toBe('26');
  });

  it('puts an advanced course in an advanced slot while general ones are open', () => {
    // Workday has four 4000-level courses toward the five-course advanced
    // requirement; the sheet should ask for one more, not two.
    const fill = fillSheet(
      csSheet,
      entriesOf(
        cs('CS 2103'),
        cs('CS 2223'),
        cs('CS 4241'),
        cs('CS 4341'),
        cs('CS 4405'),
        cs('CS 4801'),
      ),
      {},
    );
    expect(where(fill)).toMatchObject({
      'CS 2103': '17',
      'CS 2223': '18',
      'CS 4241': '26',
      'CS 4341': '27',
      'CS 4405': '28',
      'CS 4801': '29',
    });
  });

  it('sends an overflowing CS course to the rail, not a Basic Science slot', () => {
    const many = ['2102', '2103', '2104', '2105', '2106', '2107', '2108'].map(
      n => cs(`CS ${n}`),
    );
    const fill = fillSheet(csSheet, entriesOf(...many), {});
    expect(Object.keys(where(fill)).length).toBe(6);
    expect(railed(fill)).toEqual({ 'CS 2108': 'no_slot' });
    for (const k of ['31', '32', '33', '41', '42', '43', '44', '45'])
      expect(fill.placed[k]).toBeUndefined();
  });

  it('never fills a major slot that has no rule', () => {
    // Nothing on the business sheet names FIN 3000, and its BU MAJOR and
    // BREADTH ELECTIVES slots have no positive rule.
    const fill = fillSheet(businessSheet, entriesOf(cs('FIN 3000')), {});
    expect(Object.keys(fill.placed)).toEqual([]);
    expect(railed(fill)).toEqual({ 'FIN 3000': 'no_slot' });
  });

  it("keeps CS and MQP courses out of each other's slots", () => {
    const fill = fillSheet(
      csSheet,
      entriesOf(wd('XYZ 1', [REQ.mqp]), wd('IQP 1', [REQ.iqp])),
      {},
    );
    expect(where(fill)).toEqual({ 'XYZ 1': '31', 'IQP 1': '10' });
    // A project is never placed by code, so a CS-coded MQP does not take a CS slot.
    const cs4 = fillSheet(csSheet, entriesOf(wd('CS 4999', [REQ.mqp])), {});
    expect(where(cs4)).toEqual({ 'CS 4999': '31' });
  });

  it('puts MQP courses in the MQP-hinted slots inside the CS section', () => {
    const fill = fillSheet(
      csSheet,
      entriesOf(wd('MQP 3000', [REQ.mqp]), wd('MQP 3001', [REQ.mqp])),
      {},
    );
    expect(where(fill)).toEqual({ 'MQP 3000': '31', 'MQP 3001': '32' });
  });
});

describe('fillSheet: gen-ed kinds', () => {
  it('puts HU 3900 in slot 6 and other humanities in 1-5', () => {
    const fill = fillSheet(
      csSheet,
      entriesOf(wd('HU 3900', [REQ.hua]), wd('HU 1100', [REQ.hua])),
      {},
    );
    expect(where(fill)).toEqual({ 'HU 3900': '6', 'HU 1100': '1' });
  });

  it('keeps an ordinary humanities course out of the HU 3900 slot', () => {
    const six = [
      'HU 1100',
      'EN 1000',
      'AR 1100',
      'HI 1100',
      'SP 1100',
      'PY 1100',
    ];
    const fill = fillSheet(
      csSheet,
      entriesOf(...six.map(c => wd(c, [REQ.hua]))),
      {},
    );
    expect(fill.placed['6']).toBeUndefined();
    expect(Object.keys(fill.placed)).toHaveLength(5);
    expect(railed(fill)).toEqual({ 'PY 1100': 'no_slot' });
  });

  it('puts WPE courses in 7.1 to 7.4, one each, and the rest on the rail', () => {
    const wpe = ['1020', '1030', '1040', '1050', '1060'].map(n =>
      wd(`WPE ${n}`, [REQ.wpe], {
        credits: 0.75,
        period: '2025 Fall Semester',
      }),
    );
    const fill = fillSheet(csSheet, entriesOf(...wpe), {});
    expect(where(fill)).toEqual({
      'WPE 1020': '7.1',
      'WPE 1030': '7.2',
      'WPE 1040': '7.3',
      'WPE 1050': '7.4',
    });
    expect(railed(fill)).toEqual({ 'WPE 1060': 'no_slot' });
  });

  it('places social science, IQP and free electives by category', () => {
    const fill = fillSheet(
      csSheet,
      entriesOf(
        wd('ECON 1110', [REQ.ss]),
        wd('ID 2050', [REQ.ss]),
        wd('IQP 3000', [REQ.iqp]),
        wd('ART 1111', [REQ.free]),
      ),
      {},
    );
    expect(where(fill)).toEqual({
      'ECON 1110': '8',
      'ID 2050': '9',
      'IQP 3000': '10',
      'ART 1111': '13',
    });
  });

  it('keeps a social science course that fails the slot rule off the sheet', () => {
    const fill = fillSheet(csSheet, entriesOf(wd('CS 1101', [REQ.ss])), {});
    expect(railed(fill)).toEqual({ 'CS 1101': 'no_slot' });
  });

  it('prefers the sheet section for a course Workday counts twice, then the other', () => {
    const fill = fillSheet(
      csSheet,
      entriesOf(
        wd('CS 1101', [REQ.cs, REQ.free]),
        wd('CS 1102', [REQ.cs, REQ.free]),
      ),
      {},
    );
    // Only slot 16 takes 1000-level CS, so the second course falls to free electives.
    expect(where(fill)).toEqual({ 'CS 1101': '16', 'CS 1102': '13' });
  });

  it('applies a section rule to every slot on a business sheet', () => {
    const fill = fillSheet(
      businessSheet,
      entriesOf(
        wd('MA 1021', [REQ.math]),
        wd('BUS 1020', [REQ.cs]),
        wd('PH 1110', [REQ.cs]),
      ),
      {},
    );
    expect(where(fill)).toMatchObject({
      'MA 1021': '8',
      'BUS 1020': '21',
      'PH 1110': '13',
    });
  });
});

describe('fillSheet: courses Workday does not count', () => {
  it('puts unused courses on the rail as not_counted', () => {
    const fill = fillSheet(
      csSheet,
      entriesOf(wd('CS 3013', [REQ.unused]), wd('MA 2621', [REQ.total])),
      {},
    );
    expect(fill.placed).toEqual({});
    expect(railed(fill)).toEqual({
      'CS 3013': 'not_counted',
      'MA 2621': 'not_counted',
    });
  });

  it('treats a course with no requirement at all as not counted', () => {
    expect(
      railed(fillSheet(csSheet, entriesOf(wd('CS 3013', [])), {})),
    ).toEqual({ 'CS 3013': 'not_counted' });
  });

  it('places a course that also counts somewhere real', () => {
    const fill = fillSheet(
      csSheet,
      entriesOf(wd('CS 3013', [REQ.total, REQ.cs])),
      {},
    );
    expect(where(fill)).toEqual({ 'CS 3013': '22' });
  });
});

describe('fillSheet: pins', () => {
  const base = () => entriesOf(cs('CS 3013'), cs('CS 2102'));
  const keyOf = (code: string) => base().find(e => e.code === code)!.key;

  it('moves an entry to the slot it is pinned to, even if it does not fit', () => {
    const fill = fillSheet(csSheet, base(), { [keyOf('CS 3013')]: '41' });
    expect(where(fill)['CS 3013']).toBe('41');
    expect(fill.placed['41'].by).toBe('pin');
    expect(fill.placed['22']).toBeUndefined();
  });

  it('keeps auto entries out of a pinned slot', () => {
    const fill = fillSheet(csSheet, base(), { [keyOf('CS 3013')]: '17' });
    expect(where(fill)).toEqual({ 'CS 3013': '17', 'CS 2102': '18' });
  });

  it('sends an entry pinned to the rail there', () => {
    const fill = fillSheet(csSheet, base(), { [keyOf('CS 3013')]: RAIL });
    expect(railed(fill)).toEqual({ 'CS 3013': 'pinned' });
    expect(where(fill)).toEqual({ 'CS 2102': '17' });
  });

  it('ignores a pin to an unknown slot and places the entry normally', () => {
    const fill = fillSheet(csSheet, base(), { [keyOf('CS 3013')]: '999' });
    expect(where(fill)['CS 3013']).toBe('22');
    expect(fill.placed['22'].by).toBe('auto');
  });

  it('ignores a pin naming an unknown entry', () => {
    const plain = fillSheet(csSheet, base(), {});
    expect(fillSheet(csSheet, base(), { 'wd:XX 0000|none': '22' })).toEqual(
      plain,
    );
  });

  it('gives a contested slot to the earlier entry and re-places the other', () => {
    const fill = fillSheet(csSheet, base(), {
      [keyOf('CS 3013')]: '17',
      [keyOf('CS 2102')]: '17',
    });
    expect(fill.placed['17']).toMatchObject({ by: 'pin' });
    expect(fill.placed['17'].entry.code).toBe('CS 3013');
    expect(where(fill)['CS 2102']).toBe('18');
    expect(fill.placed['18'].by).toBe('auto');
  });

  it('is not sensitive to the order pins were written in', () => {
    const a = fillSheet(csSheet, base(), {
      [keyOf('CS 3013')]: '17',
      [keyOf('CS 2102')]: '17',
    });
    const b = fillSheet(csSheet, base(), {
      [keyOf('CS 2102')]: '17',
      [keyOf('CS 3013')]: '17',
    });
    expect(b).toEqual(a);
  });

  it('keeps scheduled courses on the rail until pinned', () => {
    const entries = buildSheetEntries(
      record([cs('CS 3013')]),
      [scheduled(catalogCourse('CS', '2102'))],
      2026,
    );
    const key = entries[1].key;
    expect(railed(fillSheet(csSheet, entries, {}))).toEqual({
      'CS 2102': 'schedule',
    });

    const pinned = fillSheet(csSheet, entries, { [key]: '17' });
    expect(pinned.placed['17']).toMatchObject({ by: 'pin' });
    expect(pinned.rail).toEqual([]);

    expect(railed(fillSheet(csSheet, entries, { [key]: RAIL }))).toEqual({
      'CS 2102': 'pinned',
    });
  });

  it('sends a scheduled course that lost a contested slot back to the rail', () => {
    const entries = buildSheetEntries(
      record([cs('CS 3013')]),
      [scheduled(catalogCourse('CS', '2102'))],
      2026,
    );
    const fill = fillSheet(csSheet, entries, {
      [entries[0].key]: '17',
      [entries[1].key]: '17',
    });
    expect(fill.placed['17'].entry.code).toBe('CS 3013');
    expect(railed(fill)).toEqual({ 'CS 2102': 'schedule' });
  });

  it('does not treat inherited object keys as pins', () => {
    const entry = entriesOf(wd('CS 3013', [REQ.cs]))[0];
    const fill = fillSheet(csSheet, [{ ...entry, key: 'toString' }], {});
    expect(where(fill)).toEqual({ 'CS 3013': '22' });
  });
});

describe('fillSheet: progress', () => {
  it('counts filled credits and slots per section', () => {
    const fill = fillSheet(
      csSheet,
      entriesOf(
        wd('WPE 1020', [REQ.wpe], { credits: 0.75 }),
        cs('CS 3013'),
        cs('CS 2102'),
      ),
      {},
    );
    expect(fill.progress['wellness-and-physical-education']).toEqual({
      filledCredits: 0.75,
      totalCredits: 3,
      filledSlots: 1,
      totalSlots: 4,
    });
    expect(fill.progress['computer-science']).toEqual({
      filledCredits: 6,
      totalCredits: 54,
      filledSlots: 2,
      totalSlots: 18,
    });
    expect(Object.keys(fill.progress)).toHaveLength(csSheet.sections.length);
  });
});

describe('fillSheet: determinism', () => {
  it('gives the same answer every time', () => {
    const courses = [
      cs('CS 2102'),
      cs('CS 3013'),
      cs('MA 2621'),
      wd('HU 3900', [REQ.hua]),
      wd('WPE 1020', [REQ.wpe]),
      wd('CS 1101', [REQ.unused]),
    ];
    const a = fillSheet(csSheet, entriesOf(...courses), {});
    const b = fillSheet(csSheet, entriesOf(...courses), {});
    expect(b).toEqual(a);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('is stable when only the transcript order differs among equals', () => {
    const forward = fillSheet(
      csSheet,
      entriesOf(cs('CS 2102'), cs('CS 2103')),
      {},
    );
    expect(where(forward)).toEqual({ 'CS 2102': '17', 'CS 2103': '18' });
  });
});

// A tiny sheet whose slots overlap, to check the matching is maximum.
function toySheet(rules: Array<SheetSlot['accepts']>): TrackingSheet {
  const section: SheetSection = {
    id: 'm',
    title: 'M',
    units: null,
    kind: 'major',
    column: 0,
    content: rules.map((accepts, i) => ({
      type: 'slot',
      n: String(i + 1),
      hint: null,
      termHint: null,
      credits: 3,
      unitsLabel: '1/3',
      accepts,
    })),
  };
  return {
    id: 'toy',
    program: 'Toy',
    concentration: null,
    classYear: 2029,
    title: 'Toy',
    effective: null,
    source: { url: '', page: 1 },
    notes: [],
    sections: [section],
  };
}

describe('fillSheet: matching', () => {
  it('moves an earlier entry to its second choice to seat a later one', () => {
    // Slot 1 is open to CS and MA; slot 2 only to CS 1101. Whatever order the
    // entries are tried in, both must end up seated.
    const sheet = toySheet([
      { departments: ['CS', 'MA'] },
      { courses: ['CS 1101'] },
    ]);
    const fill = fillSheet(sheet, entriesOf(cs('MA 1021'), cs('CS 1101')), {});
    expect(where(fill)).toEqual({ 'MA 1021': '1', 'CS 1101': '2' });
  });

  it('reshuffles placed entries when a later one has no free slot', () => {
    // Taken in order, A and B fill slots 1 and 3 and leave C with nothing
    // free; seating all three needs A to step over to slot 2.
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

  it('matches as many entries as any assignment could', () => {
    let seed = 12345;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const depts = ['CS', 'MA', 'PH'];
    for (let trial = 0; trial < 60; trial++) {
      const rules: Array<SheetSlot['accepts']> = Array.from(
        { length: 2 + rand(5) },
        () => {
          const kind = rand(3);
          if (kind === 0)
            return { courses: [`${depts[rand(3)]} ${1000 + rand(3)}`] };
          if (kind === 1) return { departments: [depts[rand(3)]] };
          return { departments: [depts[rand(3)]], minLevel: 1000 + rand(3) };
        },
      );
      const courses = Array.from({ length: 1 + rand(6) }, () =>
        cs(`${depts[rand(3)]} ${1000 + rand(3)}`),
      ).map((c, i) => ({ ...c, period: { ...c.period!, raw: `p${i}` } }));
      const sheet = toySheet(rules);
      const entries = entriesOf(...courses);
      const got = Object.keys(fillSheet(sheet, entries, {}).placed).length;

      const fits = entries.map(e =>
        rules.map(
          (_, s) =>
            fillSheet(toySheet([rules[s]]), [e], {}).placed['1'] !== undefined,
        ),
      );
      const best = (i: number, used: number): number => {
        if (i === entries.length) return 0;
        let top = best(i + 1, used);
        for (let s = 0; s < rules.length; s++)
          if (fits[i][s] && !(used & (1 << s)))
            top = Math.max(top, 1 + best(i + 1, used | (1 << s)));
        return top;
      };
      expect(got).toBe(best(0, 0));
    }
  });
});
