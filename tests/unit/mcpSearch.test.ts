/**
 * How the MCP search tools read a query and its filters (src/mcp/render.ts),
 * and the messages that come back when it cannot be answered.
 */
import { describe, expect, it } from 'vitest';
import {
  AFTER_A,
  BEFORE_A,
  callOn,
  course,
  customEndpoints,
  period,
  section,
  tool,
  toolOn,
} from './courseApiFixture';

describe('statements without a colon', () => {
  it('cuts a statement headed without a colon from the description', async () => {
    const { mcp, api } = await customEndpoints([
      {
        abbreviation: 'PH',
        name: 'Physics',
        courses: [
          course(
            'PH-1110-2026',
            'General Physics',
            [section(80, 'BL01', 'B', [period(['M'], '09:00', '09:50')])],
            {
              description:
                '<p>Mechanics for engineers. Recommended Background Working knowledge of differential calculus (MA 1021), and concurrent study of MA 1022. Students may not receive credit for both PH 1110 and PH 1111.</p>',
              // As the converter lifts it (extractPrerequisites).
              recommendedBackground:
                'Working knowledge of differential calculus (MA 1021), and concurrent study of MA 1022.',
            },
          ),
          course(
            'PH-594-2026',
            'Graduate Project',
            [section(81, 'F01', 'F', [period(['T'], '09:00', '09:50')])],
            {
              isGraduate: true,
              description:
                '<p>A capstone project. Prerequisites Completion of at least 24 credits, or consent of the instructor. It may be repeated.</p>',
              prerequisites:
                'Completion of at least 24 credits, or consent of the instructor.',
            },
          ),
        ],
      },
    ]);
    const ph = await toolOn(mcp, 'get_course', { course: 'PH 1110' });
    expect(ph.text).toContain(
      'Recommended background: Working knowledge of differential calculus (MA 1021), and concurrent study of MA 1022.',
    );
    // Cut from the description so it is not read twice, the rest kept.
    expect(ph.text).toContain(
      'Description: Mechanics for engineers. Students may not receive credit for both PH 1110 and PH 1111.',
    );
    expect(ph.text).toContain(
      'Prerequisites: none in a separate field; see the description.',
    );
    const project = await toolOn(mcp, 'get_course', { course: 'PH 594' });
    expect(project.text).toContain(
      'Prerequisites (as the description states): Completion of at least 24 credits, or consent of the instructor',
    );
    expect(project.text).toContain(
      'Description: A capstone project. It may be repeated.',
    );
    const http = await callOn(api, '/courses/PH1110');
    expect(http.body.recommendedBackground).toBe(
      'Working knowledge of differential calculus (MA 1021), and concurrent study of MA 1022.',
    );
    const plan = await toolOn(mcp, 'get_course', {
      course: 'PH 1110',
      year: 2027,
    });
    expect(plan.text).toContain(
      'Recommended background: Working knowledge of differential calculus',
    );
  });
});

describe('sorted searches', () => {
  const liskov = {
    id: '3',
    legacyId: 3,
    firstName: 'Barbara',
    lastName: 'Liskov',
    department: 'Mathematics',
    avgRating: 3.0,
    avgDifficulty: 1.5,
    numRatings: 20,
    wouldTakeAgainPercent: 60,
    profileUrl: 'https://example.test/barbara',
  };
  const own = () =>
    customEndpoints(
      [
        {
          abbreviation: 'MA',
          name: 'Mathematical Sciences',
          courses: [
            // Best rated: Ada; easiest: Barbara.
            course('MA-1022-2026', 'Calculus II', [
              section(90, 'BL01', 'B', [
                period(['M'], '09:00', '09:50', ['Ada Lovelace']),
              ]),
              section(91, 'BL02', 'B', [
                period(['M'], '11:00', '11:50', ['Barbara Liskov']),
              ]),
            ]),
            // Names MA 1022 in its description, taught by a better-rated
            // instructor than anyone teaching MA 1022... and an easier one.
            course(
              'MA-1023-2026',
              'Calculus III',
              [section(92, 'CL01', 'C', [period(['M'], '09:00', '09:50')])],
              { description: '<p>Follows MA 1022.</p>' },
            ),
          ],
        },
      ],
      BEFORE_A,
      [liskov],
    );

  it('shows the easiest-rated instructor under the difficulty sort', async () => {
    const { mcp } = await own();
    const easy = await toolOn(mcp, 'search_courses', {
      filters: { department: { departments: ['MA'] } },
      sort: 'difficulty',
    });
    expect(easy.text).toContain(
      'MA 1022 Calculus II | 3 cr | B | 20/60 open | easiest rated Barbara Liskov RMP 3, diff 1.5 (20)',
    );
    expect(easy.data.courses[0].topInstructor.name).toBe('Barbara Liskov');
    const best = await toolOn(mcp, 'search_courses', {
      filters: { department: { departments: ['MA'] } },
      sort: 'rating',
    });
    expect(best.text).toContain('| top Ada Lovelace RMP 4.5');
  });

  it("keeps a code search's own course first whatever the sort", async () => {
    const { mcp } = await own();
    for (const sort of ['rating', 'openSeats', 'difficulty']) {
      const { text, data } = await toolOn(mcp, 'search_courses', {
        filters: { searchText: { query: 'MA 1022' } },
        sort,
      });
      expect(
        data.courses.map((c: { code: string }) => c.code),
        sort,
      ).toEqual(['MA 1022', 'MA 1023']);
      expect(text).toContain(
        'The course the code names comes first, then the rest in that order.',
      );
    }
  });
});

describe('a code search the defaults empty', () => {
  it('says the course ran only in an ended term', async () => {
    const { text, data } = await tool(
      'search_courses',
      { filters: { searchText: { query: 'CS 2102' } } },
      AFTER_A,
    );
    expect(text).toContain(
      'CS 2102 ran only in A term, which has ended; includeEndedTerms: true shows it.',
    );
    expect(text).not.toContain('No matching courses');
    expect(data.leftOut).toEqual([
      { reason: 'endedTerms', codes: ['CS 2102'], terms: ['A'] },
    ]);
  });

  it('says the course is only an interest list so far', async () => {
    const { mcp } = await customEndpoints([
      {
        abbreviation: 'MA',
        name: 'Mathematical Sciences',
        courses: [
          course('MA-1024-2026', 'Calculus IV', [
            section(95, 'Interest List-D Term', 'D', [], 0, {
              isInterestList: true,
            }),
          ]),
        ],
      },
    ]);
    const { text } = await toolOn(mcp, 'search_courses', {
      filters: { searchText: { query: 'MA 1024' } },
    });
    expect(text).toContain(
      'MA 1024 has only an interest list so far (D term: a placeholder to join before sections open); includeInterestLists: true shows it.',
    );
  });
});

describe('an empty search with many filters', () => {
  it('tries every filter that can narrow, and names those that cannot', async () => {
    const { text, data } = await tool('search_courses', {
      filters: {
        department: { departments: ['CS'] },
        creditRange: { min: 0, max: 100 },
        graduateLevel: { level: 'all' },
        courseLevel: { min: 1, max: 9 },
        deliveryMode: { modes: ['In-Person', 'Online', 'Hybrid'] },
        offeringPattern: { categories: [1, 2, 3], includeUnknown: true },
        term: { terms: ['A'] },
        times: { mode: 'only', earliestStart: '22:00' },
      },
    });
    expect(data.total).toBe(0);
    expect(data.relaxations[0]).toMatchObject({ filter: 'times', total: 1 });
    expect(data.unrestrictive).toEqual([
      'creditRange',
      'graduateLevel',
      'courseLevel',
      'deliveryMode',
      'offeringPattern',
    ]);
    expect(text).toContain('Most restrictive: filters.times.');
    expect(text).toContain(
      'filters.creditRange, filters.graduateLevel, filters.courseLevel, filters.deliveryMode, filters.offeringPattern let every course through as given, so they are not to blame.',
    );
    expect(text).not.toContain('No single filter');
  });
});

describe('a filter that looks unrestrictive', () => {
  it('is tried when it drops a course the whole range would seem to keep', async () => {
    // A level range of 1-9 reads as every level, but a course number
    // without digits has no level and never passes it.
    const { mcp } = await customEndpoints([
      {
        abbreviation: 'ID',
        name: 'Interdisciplinary',
        courses: [
          course('ID-ISP-2026', 'Independent Study', [
            section(70, 'A01', 'A', []),
          ]),
          course('ID-2050-2026', 'Seminar', [section(71, 'A01', 'A', [])]),
        ],
      },
    ]);
    const { data } = await toolOn(mcp, 'search_courses', {
      filters: {
        searchText: { query: 'independent study' },
        courseLevel: { min: 1, max: 9 },
        graduateLevel: { level: 'all' },
      },
    });
    expect(data.total).toBe(0);
    expect(data.unrestrictive).toEqual(['graduateLevel']);
    expect(data.relaxations[0]).toMatchObject({
      filter: 'courseLevel',
      total: 1,
    });
  });
});

describe('years a course lookup cannot answer', () => {
  it('says which year a CRN is from when another is asked for', async () => {
    const past = await tool('get_course', { course: '1', year: 2025 });
    expect(past.isError).toBe(true);
    expect(past.text).toContain(
      'CRN 1 is CS 2102 section AL01 of 2026-27, not 2025-26.',
    );
    const early = await tool('get_course', { course: '6', year: 2026 });
    expect(early.text).toContain(
      'CRN 6 is MA 1021 section AL01 of 2027-28, not 2026-27.',
    );
  });

  it('forecasts only next year', async () => {
    for (const args of [
      { course: 'CS 2102', year: 2100 },
      { course: '1', year: 2030 },
    ]) {
      const far = await tool('get_course', args);
      expect(far.isError).toBe(true);
      expect(far.text).toContain(
        'Only next year (2027, 2027-28) can be forecast',
      );
    }
    const next = await tool('get_course', { course: 'CS 2102', year: 2027 });
    expect(next.isError).toBe(false);
  });

  it('says a year with no data is not in the catalog, rather than not offered', async () => {
    const code = await tool('get_course', { course: 'CS 2102', year: 2025 });
    expect(code.text).toBe(
      '2025-26 is not in this catalog (it covers 2026-27 and early 2027-28 entries), so nothing can be said about it here.',
    );
    const id = await tool('get_course', { course: 'CS-2102-1999' });
    expect(id.text).toContain('1999-00 is not in this catalog');
    // A year the catalog has, without the course: the usual answer.
    const missing = await tool('get_course', { course: 'CS-9999-2026' });
    expect(missing.text).toContain('No course CS 9999 in 2026-27.');
  });

  it('reads a CRN with leading zeros as the CRN', async () => {
    const { text } = await tool('get_course', { course: 'CRN0000001' });
    expect(text).toContain('CRN 1 is CS 2102 section AL01');
  });
});

describe('schema messages', () => {
  it('refuses a minimum above its maximum', async () => {
    for (const [min, max] of [
      ['minRating', 'maxRating'],
      ['minDifficulty', 'maxDifficulty'],
      ['minWouldTakeAgain', 'maxWouldTakeAgain'],
    ]) {
      const result = await tool('search_courses', {
        filters: { rmpRating: { [min]: 4, [max]: 2 } },
      });
      expect(result.isError).toBe(true);
      expect(result.text).toContain(`${max} must be at least ${min}`);
    }
  });

  it('explains a latestEnd that leaves no time, and takes 24:00 as an end', async () => {
    const early = await tool('search_courses', {
      filters: { times: { latestEnd: '00:00' } },
    });
    expect(early.isError).toBe(true);
    expect(early.text).toContain('latestEnd "00:00" leaves no time in the day');
    const late = await tool('search_courses', {
      filters: { times: { earliestStart: '17:00', latestEnd: '24:00' } },
    });
    expect(late.isError).toBe(false);
    expect(late.text).toContain(
      'Times read as: only within every day 17:00-24:00.',
    );
    const busy = await tool('check_conflicts', {
      crns: [40],
      busy: [{ days: ['M'], start: '18:00', end: '24:00' }],
    });
    expect(busy.isError).toBe(false);
    expect(busy.text).toContain('BUSY PSY 1400 B01');
  });

  it('takes "ALL" for every year, and names what a year or category must be', async () => {
    const all = await tool('search_courses', {
      filters: { academicYear: { year: 'ALL' } },
    });
    expect(all.isError).toBe(false);
    expect(all.data.year).toBe('all');
    const bad = await tool('search_courses', {
      filters: { academicYear: { year: 'next' } },
    });
    expect(bad.text).toContain(
      'year is a fall year as a number (2026 for 2026-27) or "all"',
    );
    const category = await tool('search_courses', {
      filters: { offeringPattern: { categories: [4] } },
    });
    expect(category.text).toContain(
      'offering categories are 1 (every year), 2 (every other year) or 3 (occasionally)',
    );
  });
});

describe('search words', () => {
  it('suggests an accented instructor for a name typed without accents', async () => {
    const { mcp } = await customEndpoints([
      {
        abbreviation: 'PH',
        name: 'Physics',
        courses: [
          course('PH-2201-2026', 'Optics', [
            section(110, 'B01', 'B', [
              period(['M'], '09:00', '09:50', ['EJ Néel']),
            ]),
          ]),
        ],
      },
    ]);
    const { text } = await toolOn(mcp, 'search_courses', {
      filters: { searchText: { query: 'Neeel', professorOnly: true } },
    });
    expect(text).toContain('did you mean EJ Néel?');
  });

  it('says which words past the cap were ignored', async () => {
    const words = Array.from({ length: 14 }, (_, i) => `topic${i}`);
    const { text } = await tool('search_courses', {
      filters: { searchText: { query: words.join(' ') } },
    });
    expect(text).toContain(
      'Searched by the first 12 distinct words; ignored: topic12 topic13.',
    );
  });
});
