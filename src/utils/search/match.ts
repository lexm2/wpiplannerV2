import type { Course } from '../../types/types';
import { getAllSections } from '../courseUtils';
import { type Code, type ParsedQuery, parseQuery } from './query';
import {
  isShort,
  isPlural,
  type FoldedText,
  wordIn,
  foldText,
  foldWords,
  textHasWord,
} from './text';
import {
  type CourseText,
  departmentPhrase,
  type Vocabulary,
  nearTokens,
  acronymStart,
  courseText,
} from './vocabulary';

/** The query names the course's department, in full or by abbreviation. */
export const namesDepartment = (text: CourseText, words: string[]) =>
  words.length > 0 && text.departmentNames.includes(departmentPhrase(words));

/** Endings a word may drop and still be the same word, for shortenedTo. */
const ENDINGS = new Set(['s', 'es', 'ed', 'er', 'ers', 'al', 'ion', 'ions']);

const ING = /^(?:[a-z])?ing$/;

/**
 * `token` is `word` without a common ending, and five letters or more:
 * "program" for "programming", "network" for "networking", "material" for
 * "materials". Not "robot" for "robotcs", a typo of "robotics". Only name
 * words are read this way; descriptions say "program" of degree programs
 * too often.
 */
function shortenedTo(word: string, token: string): boolean {
  if (token.length < 5 || !word.startsWith(token)) return false;
  const ending = word.slice(token.length);
  return ENDINGS.has(ending) || ING.test(ending);
}

/**
 * `word` starts `token`, a word of a course or department name: "software
 * eng", "intro to bio", "operating sys" half typed. Not a lone letter or
 * digit, nor an acronym the catalog defines: "ai" is not the start of
 * "aircraft". Searched `alone`, two letters start too many words to say
 * anything ("pe", "os"), and a department's code means the department: "ma"
 * is not the start of "matter".
 */
function startsToken(
  vocab: Vocabulary,
  word: string,
  token: string,
  alone: boolean,
): boolean {
  if (!token.startsWith(word)) return false;
  if (!isShort(word)) return true;
  if (!/^[a-z]{2,}$/.test(word) || vocab.definedAcronyms.has(word))
    return false;
  return !alone || (word.length > 2 && !vocab.knownDepartments.has(word));
}

/**
 * The ways a word can match a course or department name. `inside` is anywhere
 * in the text, so it is told of a whole name, never of one token.
 */
export type Hit =
  'exact' | 'plural' | 'start' | 'shortened' | 'inside' | 'typo';

/**
 * Every way `word` matches some token of a name; empty when it doesn't.
 * Collected in one pass, as a search asks this of every course it rules out.
 */
function tokenHits(
  vocab: Vocabulary,
  word: string,
  tokens: string[],
  alone: boolean,
): Hit[] {
  const hits: Hit[] = [];
  const near = nearTokens(vocab, word);
  for (const token of tokens) {
    if (token === word) hits.push('exact');
    if (isShort(word) && isPlural(word, token)) hits.push('plural');
    if (startsToken(vocab, word, token, alone)) hits.push('start');
    if (near.has(token)) hits.push('typo');
  }
  return hits;
}

/** tokenHits for words of a course name, which may also be a shorter form. */
function nameTokenHits(
  vocab: Vocabulary,
  word: string,
  tokens: string[],
  alone: boolean,
): Hit[] {
  const hits = tokenHits(vocab, word, tokens, alone);
  if (tokens.some(t => shortenedTo(word, t))) hits.push('shortened');
  return hits;
}

const isInside = (word: string, name: FoldedText) =>
  !isShort(word) && name.text.includes(word);

/** How the course name has the word; an acronym it spells out is the word. */
export function nameHits(
  vocab: Vocabulary,
  text: CourseText,
  word: string,
  alone: boolean,
): Hit[] {
  const hits = nameTokenHits(vocab, word, text.name.tokens, alone);
  if (isInside(word, text.name)) hits.push('inside');
  if (acronymStart(vocab, word, text) !== -1) hits.push('exact');
  return hits;
}

export function departmentHits(
  vocab: Vocabulary,
  text: CourseText,
  word: string,
  alone: boolean,
): Hit[] {
  const hits = tokenHits(vocab, word, text.department.tokens, alone);
  if (isInside(word, text.department)) hits.push('inside');
  return hits;
}

function codeMatches(course: Course, text: CourseText, code: Code) {
  if (code.dept) {
    return text.codes.some(c => c.startsWith(code.dept + code.number));
  }
  return course.number.toLowerCase().startsWith(code.number);
}

/** The description names the code, as prerequisites do ("MA 1022"). */
export function mentionsCode(text: CourseText, code: Code) {
  if (!code.dept) return false;
  return new RegExp(`\\b${code.dept}\\s*-?${code.number}\\b`).test(
    text.description.text,
  );
}

/** One word against the course's own text: anywhere, typo or acronym. */
function wordMatches(
  vocab: Vocabulary,
  text: CourseText,
  word: string,
  alone: boolean,
): boolean {
  if (wordIn(word, text.all)) return true;
  const near = nearTokens(vocab, word);
  return (
    (near.size > 0 && text.all.tokens.some(t => near.has(t))) ||
    nameHits(vocab, text, word, alone).length > 0 ||
    departmentHits(vocab, text, word, alone).length > 0
  );
}

/**
 * The course's own text against the query: `all` when it matches, and
 * `word(i)` for whether it matches the query's i-th word, each worked out
 * once and only when asked. Section text (instructors, rooms) is checked
 * separately by SearchTextFilter, since it differs per section. A code query
 * with words after the code needs both.
 */
export interface CourseWordMatch {
  all: boolean;
  /** False when the query names a code this course neither has nor mentions. */
  code: boolean;
  word: (index: number) => boolean;
}

export function matchWords(
  vocab: Vocabulary,
  course: Course,
  query: ParsedQuery,
): CourseWordMatch {
  const text = courseText(vocab, course);
  if (query.code) {
    const code =
      codeMatches(course, text, query.code) || mentionsCode(text, query.code);
    if (!code) return { all: false, code, word: () => false };
  } else if (namesDepartment(text, query.words)) {
    return { all: true, code: true, word: () => true };
  }
  const known: boolean[] = [];
  const alone = query.words.length === 1;
  const word = (i: number) =>
    (known[i] ??= wordMatches(vocab, text, query.words[i], alone));
  // Stops at the first word the course lacks: most of the catalog lacks the
  // first word of any query, and the rest need not be looked at.
  return { all: query.words.every((_, i) => word(i)), code: true, word };
}

/** Tokens a match may stretch over and still count as one phrase. */
const NEAR_SPAN = 6;

/**
 * The fewest description tokens spanning one match of every word, or null
 * when some word is not there: 2 for "procedural generation" written as a
 * phrase.
 */
export function descriptionSpan(
  vocab: Vocabulary,
  text: CourseText,
  words: string[],
): number | null {
  const positions = words.map(word => {
    const near = nearTokens(vocab, word);
    return text.description.tokens.flatMap((t, i) =>
      near.has(t) || wordIn(word, { text: t, tokens: [t] }) ? [i] : [],
    );
  });
  if (positions.some(p => p.length === 0)) return null;
  let best = Infinity;
  // Anchor on each match of the first word; nearest match of each other.
  for (const anchor of positions[0]) {
    let lo = anchor;
    let hi = anchor;
    for (const ps of positions.slice(1)) {
      const nearest = ps.reduce((a, b) =>
        Math.abs(b - anchor) < Math.abs(a - anchor) ? b : a,
      );
      lo = Math.min(lo, nearest);
      hi = Math.max(hi, nearest);
    }
    best = Math.min(best, hi - lo + 1);
  }
  return best;
}

export const isNear = (span: number | null, words: number) =>
  span !== null && span <= NEAR_SPAN + words - 2;

/**
 * Where the words run through the name in order, one name word each: the
 * index of the first, and whether any was a typo. Each word may be the
 * whole name word, its start, a shorter form or a typo of it, so "intro to
 * programming" runs through "Introduction To Program Design" and "machine
 * lerning" through "Machine Learning". Null when the words are not there
 * together.
 */
export function phraseInName(
  vocab: Vocabulary,
  text: CourseText,
  words: string[],
): { at: number; typo: boolean } | null {
  const { tokens } = text.name;
  for (let at = 0; at + words.length <= tokens.length; at++) {
    let typo = false;
    const runs = words.every((word, k) => {
      const hits = nameTokenHits(
        vocab,
        word,
        [tokens[at + k]],
        words.length === 1,
      );
      if (hits.length === 0) return false;
      if (hits.every(h => h === 'typo')) typo = true;
      return true;
    });
    if (runs) return { at, typo };
  }
  return null;
}

/**
 * How a course matched a query, for telling a strong match from a weak one:
 * - code: its own or a cross-listed code is the one asked for;
 * - mentions: only its description names the code ("MA 1022" in a
 *   prerequisite);
 * - title: every word is in the name, code, department or degree tags;
 * - description: some word only in the description, the words together
 *   (within a few words of each other);
 * - scattered: some word only in the description, the words far apart;
 * - sectionTitle: a section's own title supplied the missing words
 *   ("B01 - ST: AI and Economics" under ECON 2800 Special Topics);
 * - section: an instructor or room matched.
 */
export type SearchMatch =
  | 'code'
  | 'mentions'
  | 'title'
  | 'description'
  | 'scattered'
  | 'sectionTitle'
  | 'section';

/** The titles some sections carry after their number: "ST: AI and Economics". */
function sectionTitles(course: Course): string {
  return getAllSections(course)
    .map(s => foldText(s.number.split(' - ').slice(1).join(' - ')))
    .join(' ');
}

export function describe(
  vocab: Vocabulary,
  course: Course,
  query: string,
): SearchMatch {
  const parsed = parseQuery(vocab, query);
  const text = courseText(vocab, course);
  if (parsed.code) {
    return codeMatches(course, text, parsed.code) ? 'code' : 'mentions';
  }
  if (namesDepartment(text, parsed.words)) return 'title';
  const { all, word } = matchWords(vocab, course, parsed);
  if (!all) {
    const titles = foldWords(sectionTitles(course));
    const fromTitles = parsed.words.every(
      (w, i) => word(i) || textHasWord(titles, w),
    );
    return fromTitles ? 'sectionTitle' : 'section';
  }
  const alone = parsed.words.length === 1;
  const inTitle = (word: string) =>
    nameHits(vocab, text, word, alone).length > 0 ||
    departmentHits(vocab, text, word, alone).length > 0 ||
    text.codes.some(c => c.startsWith(word)) ||
    wordIn(word, text.tags);
  if (parsed.words.every(inTitle)) return 'title';
  if (alone) return 'description';
  return isNear(descriptionSpan(vocab, text, parsed.words), parsed.words.length)
    ? 'description'
    : 'scattered';
}
