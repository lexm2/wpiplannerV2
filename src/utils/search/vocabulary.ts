import type { Course } from '../../types/types';
import { editDistance } from '../editDistance';
import {
  type FoldedText,
  foldText,
  foldWords,
  stripMarks,
  numeral,
  tokenize,
} from './text';

/**
 * What search learns from the course text it reads, held by one SearchIndex
 * per catalog: a catalog that replaces another gets a new index, so nothing
 * the old courses taught carries over, and nothing changes under a search
 * still reading the old catalog.
 */
export interface Vocabulary {
  /**
   * Department codes the catalog has, lowercased. A single digit makes a
   * code only after one of these: "CS 2" is every CS 2xxx, while "calc 2"
   * is two words.
   */
  knownDepartments: Set<string>;
  /**
   * Acronyms the catalog itself defines, "artificial intelligence (AI)":
   * the acronym, lowercased, to the words it stands for.
   */
  definedAcronyms: Map<string, Set<string>>;
  /**
   * Each course name, numbering aside, to the codes offering it: "operating
   * systems" to CS3013 and CS502.
   */
  subjectCodes: Map<string, Set<string>>;
  /**
   * Every token of every course text built, so a query word's typo matches
   * are worked out once per distinct token (nearTokens) rather than once
   * per token of every course.
   */
  tokens: Set<string>;
  /**
   * Query words to the vocabulary tokens each is a typo of (nearPrefix),
   * kept up to date as the vocabulary grows. Forgotten past a few dozen
   * words, as a session of searches would otherwise pile them up.
   */
  nearCache: Map<string, Set<string>>;
  /**
   * Each course's text, built once. Catalog Course objects are never
   * mutated (a data refresh builds new ones), so entries cannot go stale.
   */
  texts: WeakMap<Course, CourseText>;
}

/**
 * A department name as words, "and" left out, since the catalog writes
 * "Interactive Media & Game Development" and students "... and Game ...".
 */
export const departmentPhrase = (words: string[]) =>
  words.filter(w => w !== 'and').join(' ');

// Not part of an acronym: "Art and Industry" does not spell "AI".
const ACRONYM_STOP = new Set(['and', 'the', 'for', 'with', 'from', 'into']);

const DEFINITION_RE = /((?:[A-Za-z]+[ -]){1,4}[A-Za-z]+)\s*\(([A-Z]{2,4})\)/g;

function learnAcronyms(vocab: Vocabulary, raw: string): void {
  const { definedAcronyms } = vocab;
  for (const [, phrase, acronym] of raw.matchAll(DEFINITION_RE)) {
    const words = phrase.toLowerCase().split(/[ -]/).slice(-acronym.length);
    if (words.map(w => w[0]).join('') !== acronym.toLowerCase()) continue;
    const key = acronym.toLowerCase();
    if (!definedAcronyms.has(key)) definedAcronyms.set(key, new Set());
    definedAcronyms.get(key)!.add(words.join(' '));
  }
}

/**
 * A name's words read as a defined expansion: the same words, or for three
 * or more all but one ("computer aided design" for CAD defined as
 * "computer aided drawing").
 */
function sameExpansion(run: string[], expansion: string): boolean {
  const words = expansion.split(' ');
  const same = run.filter((t, i) => t === words[i]).length;
  return same === run.length || (run.length >= 3 && same >= run.length - 1);
}

/**
 * Where in the name the words start whose initials spell `word` (2-4
 * letters), or -1: "ai" in "Introduction To Artificial Intelligence".
 * Initials alone spell
 * too much ("Accelerated Introduction"), so the words must be what the
 * catalog defines the acronym as somewhere, or the course's own text must
 * use the acronym, or they must be the whole name, numbering aside, of a
 * subject the catalog offers under two codes or more ("os": CS 3013 and
 * CS 502 "Operating Systems"; "dl": "Deep Learning" four times over). A
 * one-off name is too often a chance spelling ("pe": "Project
 * Evaluation"), where a subject taught at both levels is a field with a
 * name of its own.
 */
export function acronymStart(
  vocab: Vocabulary,
  word: string,
  text: CourseText,
): number {
  if (word.length < 2 || word.length > 4 || !/^[a-z]+$/.test(word)) {
    return -1;
  }
  const defined = vocab.definedAcronyms.get(word);
  const usedHere = text.description.tokens.includes(word);
  const { tokens } = text.name;
  const spells = (run: string[]) =>
    run.length === word.length &&
    run.every(t => t.length >= 3 && !ACRONYM_STOP.has(t)) &&
    run.map(t => t[0]).join('') === word;
  if (!defined && !usedHere) {
    const subject = subjectOf(tokens);
    const codes = vocab.subjectCodes.get(subject.join(' '))?.size ?? 0;
    return codes >= 2 && spells(subject) ? 0 : -1;
  }
  return tokens.findIndex((_, i) => {
    const run = tokens.slice(i, i + word.length);
    if (!spells(run)) return false;
    return usedHere || [...defined!].some(e => sameExpansion(run, e));
  });
}

/** A name's words without the number ending a sequel's: "deep learning". */
function subjectOf(nameTokens: string[]): string[] {
  let end = nameTokens.length;
  while (end > 0 && /^\d+$/.test(nameTokens[end - 1])) end--;
  return nameTokens.slice(0, end);
}

function learnSubject(
  vocab: Vocabulary,
  nameTokens: string[],
  code: string,
): void {
  const { subjectCodes } = vocab;
  const subject = subjectOf(nameTokens).join(' ');
  if (!subjectCodes.has(subject)) subjectCodes.set(subject, new Set());
  subjectCodes.get(subject)!.add(code);
}

export interface CourseText {
  /** Everything searchable about the course, its numerals also as digits. */
  all: FoldedText;
  /** The name, its words with Roman numerals as digits. */
  name: FoldedText;
  /** "computer science" and "cs", for a query naming the department. */
  departmentNames: string[];
  department: FoldedText;
  /** Degree attributes and course types. */
  tags: FoldedText;
  description: FoldedText;
  /** "ma1022", then each cross-listed code the same way. */
  codes: string[];
}

/**
 * Filtered copies of catalog courses to the course each copies. A copy
 * differs only in its sections, and course text reads none of them, so it
 * shares the original's text.
 */
const originals = new WeakMap<Course, Course>();

/**
 * Records `copy` as `original` with some of its sections left out (see
 * reconstructCourses, in SectionFilterPipeline.ts), so search reads the text it
 * already built for the original rather than building it again.
 */
export function noteCourseCopy(copy: Course, original: Course): void {
  originals.set(copy, originals.get(original) ?? original);
}

/** Reads a course not read before; whether it was one. */
export function readCourse(vocab: Vocabulary, course: Course): boolean {
  if (vocab.texts.has(originals.get(course) ?? course)) return false;
  courseText(vocab, course);
  return true;
}

/** The course's text, built and learned from on first read. */
export function courseText(vocab: Vocabulary, given: Course): CourseText {
  const course = originals.get(given) ?? given;
  let text = vocab.texts.get(course);
  if (text) return text;

  const code = foldText(`${course.departmentAbbr}${course.number}`);
  const codes = [
    code,
    ...course.crossListedWith.map(c => foldText(c).replace(/[\s-]/g, '')),
  ];
  const name = foldWords(course.name);
  const description = foldWords(course.description);
  const department = foldWords(
    `${course.departmentAbbr} ${course.departmentName}`,
  );
  const tags = foldWords(
    [...course.degreeAttributes, ...course.courseTypes].join(' '),
  );
  const all = [
    foldText(`${course.departmentAbbr} ${course.number}`),
    ...codes,
    ...course.crossListedWith.map(foldText),
    name.text,
    description.text,
    department.text,
    tags.text,
  ].join(' ');

  learnAcronyms(vocab, stripMarks(`${course.name} ${course.description}`));
  for (const c of codes) {
    vocab.knownDepartments.add(c.replace(/[^a-z].*$/, ''));
  }
  const nameTokens = name.tokens.map(numeral);
  learnSubject(vocab, nameTokens, code);
  const tokens = tokenize(all);
  const distinct = [...new Set([...tokens, ...tokens.map(numeral)])];
  learnTokens(vocab, distinct);
  text = {
    all: { text: all, tokens: distinct },
    name: { text: name.text, tokens: nameTokens },
    departmentNames: [
      departmentPhrase(tokenize(foldText(course.departmentName))),
      foldText(course.departmentAbbr),
    ],
    department,
    tags,
    description,
    codes,
  };
  vocab.texts.set(course, text);
  return text;
}

/** How many edits a word may be off by and still match: 0 below 5 letters. */
function typoAllowance(word: string): number {
  if (word.length >= 9) return 2;
  if (word.length >= 5) return 1;
  return 0;
}

/** `word` is within its typo allowance of the start of `token`. */
function nearPrefix(word: string, token: string): boolean {
  const limit = typoAllowance(word);
  if (limit === 0 || token.length < word.length - limit) return false;
  return editDistance(word, token, limit, true) <= limit;
}

const NEAR_CACHE_WORDS = 32;

function learnTokens(vocab: Vocabulary, tokens: string[]): void {
  for (const token of tokens) {
    if (vocab.tokens.has(token)) continue;
    vocab.tokens.add(token);
    for (const [word, near] of vocab.nearCache) {
      if (nearPrefix(word, token)) near.add(token);
    }
  }
}

const NONE: ReadonlySet<string> = new Set();

/**
 * The tokens of any course text that `word` is a typo of: nearPrefix over
 * each, worked out once.
 */
export function nearTokens(
  vocab: Vocabulary,
  word: string,
): ReadonlySet<string> {
  if (typoAllowance(word) === 0) return NONE;
  const { nearCache } = vocab;
  let near = nearCache.get(word);
  if (near) return near;
  if (nearCache.size >= NEAR_CACHE_WORDS) nearCache.clear();
  near = new Set();
  for (const token of vocab.tokens) {
    if (nearPrefix(word, token)) near.add(token);
  }
  nearCache.set(word, near);
  return near;
}
