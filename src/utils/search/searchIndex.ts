import type { Course } from '../../types/types';
import {
  type CourseWordMatch,
  matchWords,
  type SearchMatch,
  describe,
} from './match';
import { type ParsedQuery, parseQuery } from './query';
import { relevanceScore } from './rank';
import { type Vocabulary, readCourse } from './vocabulary';

/**
 * Text search over courses, shared by SearchTextFilter (what matches) and
 * the relevance ranking (in what order), so the two always agree.
 *
 * A query is either a course code, matched by prefix ("MA 1022", "ma1022",
 * "MA_1022", "CS 21" for every CS 21xx, "CS2" for every CS 2xxx of a
 * department the catalog has, or a bare number "1022") and
 * optionally followed by words that must match too ("MA 1022 calculus"),
 * or words. Roman numerals I-IV and digits 1-4 are the same word. Every word
 * must match somewhere in the course (its code, name, description,
 * department, degree attributes, course types or cross-listed codes) or in
 * the section (instructor, room, section number): "game design" needs both
 * words. A word of five letters or more also matches with one typo ("robtics",
 * "robotcs"), and nine or more with two. A word of three letters or fewer
 * matches only a whole word (or its plural), so "AI" finds "AI in Writing"
 * but not "Aircraft"; it also matches the initials of consecutive words of
 * the name ("AI": "Artificial Intelligence", "CAD": "Computer Aided Design").
 * A degree project reads the same however it is written: "MQPs", "Major
 * Qualifying Project". Accents are ignored on both sides: "Neel" finds "Néel", "Martín" "Martin".
 */

/**
 * Search over one catalog's courses, holding what it learns from their
 * text: departments, the acronyms the catalog defines, subjects taught
 * under several codes, and every word for typo matching. Each catalog gets
 * its own, built before the catalog is put in use, so a refresh swaps the
 * courses and their vocabulary in one step. Courses the index has not read
 * are read on first use, but reading them all up front (the constructor,
 * add) means acronyms one course defines apply to all of them whatever
 * order they are matched in.
 */
export class SearchIndex {
  private readonly vocab: Vocabulary = {
    knownDepartments: new Set(),
    definedAcronyms: new Map(),
    subjectCodes: new Map(),
    tokens: new Set(),
    nearCache: new Map(),
    texts: new WeakMap(),
  };

  /**
   * The last query's matches. An API search that finds nothing is run again
   * without each of its filters, asking the same of every course.
   */
  private last: { text: string; matches: Map<Course, CourseWordMatch> } | null =
    null;

  constructor(courses: Iterable<Course> = []) {
    this.add(courses);
  }

  /** Reads courses joining the catalog (the tutorial's); known ones are skipped. */
  add(courses: Iterable<Course>): void {
    for (const course of courses) {
      // A new course can teach an acronym that others then match by.
      if (readCourse(this.vocab, course)) this.last = null;
    }
  }

  parse(query: string): ParsedQuery {
    return parseQuery(this.vocab, query);
  }

  matchCourseWords(course: Course, query: ParsedQuery): CourseWordMatch {
    if (this.last?.text !== query.text) {
      this.last = { text: query.text, matches: new Map() };
    }
    const { matches } = this.last;
    let match = matches.get(course);
    if (!match) {
      match = matchWords(this.vocab, course, query);
      matches.set(course, match);
    }
    return match;
  }

  describeMatch(course: Course, query: string): SearchMatch {
    return describe(this.vocab, course, query);
  }

  /**
   * Relevance of a course to a query, higher is better, 0 for no match on
   * the course's own text. Tiers, strongest first: the course code (with
   * any words after it ranked within), a query naming the course's
   * department ("computer science", "CS": its courses in number order), the
   * whole query in the name, each word in the name, then the department,
   * degree attributes and course types, and last the description. A course
   * matched only through an instructor or room scores just its tie-breaks.
   */
  score(course: Course, query: string): number {
    return relevanceScore(this.vocab, course, this.parse(query));
  }

  /**
   * Ranks courses by relevance to a search query, best first. Sorts in
   * place, as callers expect the same array back.
   */
  rank(courses: Course[], query: string): Course[] {
    if (!query.trim()) return courses;
    this.add(courses);

    // Score each course once rather than on every comparison, reading the
    // query once for them all.
    const parsed = this.parse(query);
    const scores = new Map<Course, number>();
    for (const course of courses) {
      scores.set(course, relevanceScore(this.vocab, course, parsed));
    }
    return courses.sort((a, b) => scores.get(b)! - scores.get(a)!);
  }

  /**
   * The phrases a query word is read as, by the acronyms the catalog
   * defines: "ai" is "artificial intelligence".
   */
  acronymExpansions(word: string): string[] {
    return [...(this.vocab.definedAcronyms.get(word.toLowerCase()) ?? [])];
  }
}
