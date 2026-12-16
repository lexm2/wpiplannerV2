/**
 * Which sections the MCP tools show or leave out, and how they read them
 * (src/mcp/render.ts): terms, years, availability and labs.
 */
import { describe, expect, it } from 'vitest';
import {
  AFTER_A,
  callOn,
  course,
  customEndpoints,
  IN_B,
  period,
  section,
  tool,
  toolOn,
} from './courseApiFixture';

describe('early entries of an unpublished year', () => {
  it('marks one tentative however it is reached', async () => {
    for (const args of [
      { course: '6' },
      { course: 'MA-1021-2027' },
      { course: 'MA 1021', year: 2027 },
    ]) {
      const { text, data } = await tool('get_course', args);
      expect(text).toContain(
        '2027-28 is not published yet; this is one of its 2 early entries: its term, times, room and instructor are tentative and may change, and it cannot be registered for yet.',
      );
      expect(text).toContain(
        'TENTATIVE: early entry, not yet published or registrable:',
      );
      expect(data.earlyEntry).toBe(true);
    }
    const crn = await tool('get_course', { course: '6' });
    expect(crn.text).toContain(
      'CRN 6 is MA 1021 section AL01 (A term of 2027-28).',
    );
    const current = await tool('get_course', { course: 'MA 1021' });
    expect(current.text).not.toContain('TENTATIVE');
  });

  it('refuses an early entry in a schedule check and compares only within a year', async () => {
    const one = await tool('check_conflicts', { crns: [6] });
    expect(one.text).toContain(
      "PROBLEM: MA 1021 AL01 (CRN 6) is a 2027-28 early entry: that year's schedule is not published, so it cannot be registered for now",
    );
    expect(one.text).not.toContain('valid set');
    // Both meet Monday 10:00 in A term, but of different years.
    const pair = await tool('check_conflicts', { crns: [6, 1] });
    expect(pair.text).not.toContain('CONFLICT');
    expect(pair.data.issues.map((i: { kind: string }) => i.kind)).toContain(
      'otherYear',
    );
  });

  it('ignores CRNs of another year in a search fitted around them', async () => {
    const { text, data } = await tool('search_courses', {
      filters: {
        periodConflict: { crns: [6] },
        department: { departments: ['CS'] },
      },
    });
    expect(text).toContain(
      'filters.periodConflict ignores CRN 6: not 2026-27 sections, so they cannot clash with the ones searched.',
    );
    expect(data.courses.map((c: { code: string }) => c.code)).toContain(
      'CS 2102',
    );
  });

  it('searches every year with the ended-term rule, per-year cross-listings and early entries labelled', async () => {
    const { text, data } = await tool(
      'search_courses',
      { filters: { academicYear: { year: 'all' } }, includeSections: true },
      AFTER_A,
    );
    // CS 2102 runs only in this year's A, which has ended; next year's A
    // early entry stays, labelled.
    const ids = data.courses.map((c: { id: string }) => c.id);
    expect(ids).not.toContain('CS-2102-2026');
    expect(ids).toContain('MA-1021-2027');
    expect(data.excludedEndedTerms).toEqual(['A']);
    expect(text).toContain(
      'Sections in 2026-27 terms that have ended (A) are left out',
    );
    // DS 502 and MA 543 are one class this year: one row, beside next
    // year's own DS 502.
    expect(ids).toContain('DS-502-2026');
    expect(ids).toContain('DS-502-2027');
    expect(ids).not.toContain('MA-543-2026');
    const early = data.courses.find(
      (c: { id: string }) => c.id === 'MA-1021-2027',
    );
    expect(early.earlyEntry).toBe(true);
    expect(early.sections).toBeUndefined();
    expect(text).toContain(
      'MA 1021 Calculus I | 3 cr | A (tentative) | 2027-28 early entry: not published, cannot be scheduled yet',
    );
    expect(data.totals.seatsYear).toBe(2026);
    expect(text).toContain(
      '; seats in 2026-27 only, the year that can be scheduled:',
    );
  });
});

describe('sections off their term dates', () => {
  const lab = (crn: number, number: string, start: string, end: string) =>
    section(crn, number, 'B', [period(['T', 'F'], '14:00', '16:50')], 5, {
      seats: 5,
      startDate: start,
      endDate: end,
    });
  const own = () =>
    customEndpoints([
      {
        abbreviation: 'BB',
        name: 'Biology and Biotechnology',
        courses: [
          // Two runs of one half-unit lab, in each half of B term.
          course('BB-3813-2026', 'Cell Culture Laboratory', [], {
            standaloneLabs: [
              lab(50, 'BX01', '2026-02-01', '2026-02-10'),
              lab(51, 'BX02', '2026-02-11', '2026-02-20'),
            ],
          }),
          // The first half of the F semester only (F runs Jan 1 to Feb 20).
          course('BB-504-2026', 'Biomanufacturing', [
            section(52, 'F01', 'F', [period(['M'], '09:00', '09:50')], 10, {
              startDate: '2026-01-01',
              endDate: '2026-01-30',
            }),
          ]),
          course('BB-505-2026', 'Bioprocessing', [
            section(53, 'B01', 'B', [period(['M'], '09:00', '09:50')], 10, {
              startDate: '2026-02-01',
              endDate: '2026-02-20',
            }),
          ]),
        ],
      },
    ]);

  it('shows a section its own dates when they are not its term', async () => {
    const { mcp } = await own();
    const course = await toolOn(mcp, 'get_course', { course: 'BB 504' });
    expect(course.text).toContain(
      'F01 CRN 52 | runs 2026-01-01 to 2026-01-30 | M 09:00-09:50',
    );
    expect(course.data.sections[0]).toMatchObject({
      startDate: '2026-01-01',
      endDate: '2026-01-30',
    });
    const whole = await toolOn(mcp, 'get_course', { course: 'BB 505' });
    expect(whole.text).not.toContain('runs 2026');
    expect(whole.data.sections[0].startDate).toBeUndefined();
    const search = await toolOn(mcp, 'search_courses', {
      filters: { department: { departments: ['BB'] } },
      includeSections: true,
    });
    expect(search.text).toContain(
      'BX01 CRN 50 B | runs 2026-02-01 to 2026-02-10 | TF 14:00-16:50',
    );
  });

  it('finds no clash between sections whose dates never meet', async () => {
    const { mcp } = await own();
    const labs = await toolOn(mcp, 'check_conflicts', { crns: [50, 51] });
    expect(labs.text).not.toContain('CONFLICT');
    // Still two runs of one lab: take one.
    expect(labs.text).toContain('PROBLEM: 2 BB 3813 labs chosen');
    const halves = await toolOn(mcp, 'check_conflicts', { crns: [52, 53] });
    expect(halves.text).not.toContain('CONFLICT');
    expect(halves.data.conflicts).toEqual([]);
  });
});

describe('full sections left out', () => {
  it('counts each hidden full section once, under a hidden lecture too, and no placeholder', async () => {
    const { mcp, api } = await customEndpoints([
      {
        abbreviation: 'MA',
        name: 'Mathematical Sciences',
        courses: [
          course('MA-1022-2026', 'Calculus II', [
            {
              section: section(
                60,
                'BL01',
                'B',
                [period(['M'], '09:00', '09:50')],
                0,
              ),
              compatibleLabs: [
                section(61, 'BD01', 'B', [period(['T'], '09:00', '09:50')], 0),
              ],
            },
            {
              section: section(62, 'BL02', 'B', [
                period(['M'], '11:00', '11:50'),
              ]),
              compatibleLabs: [
                section(63, 'BD02', 'B', [period(['T'], '11:00', '11:50')], 0),
                section(64, 'BD03', 'B', [period(['T'], '12:00', '12:50')]),
              ],
            },
            section(65, 'Interest List-B Term', 'B', [], 0, {
              isInterestList: true,
            }),
          ]),
        ],
      },
    ]);
    const args = { course: 'MA 1022', includeFull: false, terms: ['B'] };
    const tool = await toolOn(mcp, 'get_course', args);
    // BL01, its lab BD01, and BD02; never the interest list.
    expect(tool.data.omitted.fullSections).toBe(3);
    expect(tool.text).toContain('3 full sections (includeFull: true)');
    const http = await callOn(
      api,
      '/courses/MA1022?includeFull=false&terms=B&includeInterestLists=true',
    );
    expect(http.body.omitted.fullSections).toBe(3);
    expect(http.body.sections.map((s: { crn: number }) => s.crn)).toEqual([
      62, 65, 64,
    ]);
  });
});

describe('sections that read as something else', () => {
  const at = (p: ReturnType<typeof period>, location: string) => ({
    ...p,
    location,
  });
  const own = () =>
    customEndpoints([
      {
        abbreviation: 'WPE',
        name: 'Wellness and Physical Education',
        courses: [
          // A varsity team: Workday's 999 seats, no practice times listed.
          course('WPE-2001-2026', 'Varsity Basketball', [
            section(
              70,
              'B01',
              'B',
              [{ ...period([], '', ''), isAsync: true, location: 'Unknown' }],
              990,
              { seats: 999 },
            ),
          ]),
        ],
      },
      {
        abbreviation: 'HU',
        name: 'Humanities and Arts',
        courses: [
          course('HU-3900-2026', 'Inquiry Seminar', [
            section(71, 'B01', 'B', [
              at(period(['M'], '10:00', '10:50'), 'Daniels Hall 102E'),
              at(period(['T'], '10:00', '11:50'), 'Salisbury Labs 226'),
              at(period(['R'], '10:00', '10:50'), 'Daniels Hall 102E'),
            ]),
          ]),
        ],
      },
      {
        abbreviation: 'CS',
        name: 'Computer Science',
        courses: [
          course('CS-3733-2026', 'Software Engineering', [
            section(72, 'BL01', 'B', [period(['M'], '12:00', '12:50')], -7),
          ]),
        ],
      },
      {
        abbreviation: 'CP',
        name: 'Career Preparation',
        courses: [
          course('CP-1001-2026', 'Career Preparation', [
            section(73, 'B101', 'B', [period(['W'], '12:00', '12:50')], -1, {
              seats: 0,
            }),
          ]),
        ],
      },
    ]);

  it('says a team enrolls by membership, and has no listed practice times', async () => {
    const { mcp } = await own();
    const team = await toolOn(mcp, 'get_course', { course: 'WPE 2001' });
    expect(team.text).toContain(
      'B01 CRN 70 | no set meeting times listed | Ada Lovelace',
    );
    expect(team.text).toContain(
      '"No seat cap" sections (varsity and club teams, ensembles) enroll by team or ensemble membership; the seat count is a placeholder, not open seats.',
    );
    expect(team.text).toContain(
      'Degree attributes: none on record (tags are incomplete; see the degree audit)',
    );
    const search = await toolOn(mcp, 'search_courses', {
      filters: { department: { departments: ['WPE'] } },
    });
    expect(search.text).toContain('enroll by team or ensemble membership');
    const check = await toolOn(mcp, 'check_conflicts', { crns: [70] });
    expect(check.text).toContain(
      'Note: WPE 2001 B01 (CRN 70) enrolls by team or ensemble membership; its seat count (999) is a placeholder, not open seats.',
    );
    // Undergraduate: no "usual for graduate courses".
    const plan = await toolOn(mcp, 'get_course', {
      course: 'WPE 2001',
      year: 2027,
    });
    expect(plan.text).toContain(
      'No offering pattern on record, so whether it runs in 2027-28 is unknown.',
    );
  });

  it('gives each meeting its room when the rooms differ', async () => {
    const { mcp } = await own();
    const { text, data } = await toolOn(mcp, 'get_course', {
      course: 'HU 3900',
    });
    expect(text).toContain(
      'B01 CRN 71 | M 10:00-10:50 (Daniels Hall 102E); T 10:00-11:50 (Salisbury Labs 226); R 10:00-10:50 (Daniels Hall 102E) | Ada Lovelace',
    );
    expect(data.sections[0].location).toBeUndefined();
  });

  it('never sends negative open seats, and reads a capacity of 0 as listed', async () => {
    const { mcp, api } = await own();
    const over = await toolOn(mcp, 'get_course', { course: 'CS 3733' });
    expect(over.text).toContain('FULL 37/30');
    expect(over.data.sections[0]).toMatchObject({
      seatsAvailable: 0,
      overEnrolled: 7,
    });
    const http = await callOn(api, '/courses/CS3733');
    expect(http.body.sections[0]).toMatchObject({
      seatsAvailable: 0,
      overEnrolled: 7,
    });
    const zero = await toolOn(mcp, 'get_course', { course: 'CP 1001' });
    expect(zero.text).toContain('capacity 0 listed');
    expect(zero.text).not.toContain('FULL 1/0');
  });
});

describe('terms in progress', () => {
  it('says adding late may need approval, in each tool', async () => {
    const course = await tool('get_course', { course: 'PH 1110' }, IN_B);
    expect(course.text).toContain(
      'B term (2026-02-01 to 2026-02-20), in progress (started 2026-02-01): adding late may need instructor or registrar approval:',
    );
    const check = await tool('check_conflicts', { crns: [20, 22] }, IN_B);
    expect(check.text).toContain(
      'Note: B term is in progress (started 2026-02-01): adding PH 1110 BL01, PH 1110 BX01 now is late and may need instructor or registrar approval.',
    );
    const info = await tool('get_catalog_info', {}, IN_B);
    expect(info.text).toContain('B 2026-02-01 to 2026-02-20 (in progress)');
    expect(info.text).toContain(
      'B and F are in progress: adding a section late may need instructor or registrar approval.',
    );
    expect(info.text).toContain('Degree attribute tags are incomplete');
  });

  it('never counts an interest list as a second lecture', async () => {
    const { data } = await tool('check_conflicts', { crns: [9, 4] });
    expect(data.issues.map((i: { kind: string }) => i.kind)).toEqual([
      'interestList',
    ]);
  });
});

describe('courses lost through their labs', () => {
  const own = () =>
    customEndpoints([
      {
        abbreviation: 'ECE',
        name: 'Electrical and Computer Engineering',
        courses: [
          course('ECE-3849-2026', 'Real-Time Systems', [
            {
              section: section(100, 'BL01', 'B', [
                period(['M'], '09:00', '09:50'),
              ]),
              compatibleLabs: [
                // Clashes with CRN 102; the other has too few seats.
                section(103, 'BX01', 'B', [period(['T'], '14:00', '14:50')]),
                section(104, 'BX02', 'B', [period(['W'], '14:00', '14:50')], 1),
              ],
            },
          ]),
          course('ECE-2010-2026', 'Circuits', [
            {
              section: section(105, 'BL01', 'B', [
                period(['M'], '11:00', '11:50'),
              ]),
              compatibleLabs: [
                section(106, 'BX01', 'B', [
                  { ...period([], '', ''), isAsync: true },
                ]),
              ],
            },
          ]),
          course('ECE-1000-2026', 'Seminar', [
            section(102, 'B01', 'B', [period(['T'], '14:00', '14:50')]),
          ]),
        ],
      },
    ]);

  it('says when each lab fails a different filter', async () => {
    const { mcp } = await own();
    const { text, data } = await toolOn(mcp, 'search_courses', {
      filters: {
        availability: { minAvailable: 5 },
        periodConflict: { crns: [102] },
        department: { departments: ['ECE'] },
      },
    });
    expect(data.courses.map((c: { code: string }) => c.code)).not.toContain(
      'ECE 3849',
    );
    expect(text).toContain(
      '1 course dropped because none of its labs passes all of these filters together (filters.availability, filters.periodConflict): ECE 3849.',
    );
  });

  it('says a lab with no set times failed for having none', async () => {
    const { mcp } = await own();
    const { text } = await toolOn(mcp, 'search_courses', {
      filters: {
        times: { earliestStart: '08:00' },
        department: { departments: ['ECE'] },
      },
    });
    expect(text).toContain(
      '1 course dropped because its labs have no set meeting times (filters.times.includeAsync: true keeps them) (filters.times): ECE 2010.',
    );
  });
});
