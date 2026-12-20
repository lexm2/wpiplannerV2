import type { Course } from '../../types/types';
import { courseLevel, getAllSections } from '../courseUtils';
import {
  mentionsCode,
  type Hit,
  phraseInName,
  nameHits,
  departmentHits,
  descriptionSpan,
  isNear,
  namesDepartment,
  matchWords,
} from './match';
import type { Code, ParsedQuery } from './query';
import { wordIn, isShort } from './text';
import {
  type CourseText,
  type Vocabulary,
  acronymStart,
  courseText,
} from './vocabulary';

/** The code tier: above anything a word query can reach. */
function codeScore(course: Course, text: CourseText, code: Code) {
  const [own, ...crossListed] = text.codes;
  const want = code.dept + code.number;
  let score = 0;
  if (code.dept) {
    if (own === want) score += 3000;
    else if (own.startsWith(want)) score += 2000;
    else if (crossListed.includes(want)) score += 2500;
    else if (crossListed.some(c => c.startsWith(want))) score += 1800;
  } else if (course.number.toLowerCase() === code.number) score += 2400;
  else if (course.number.toLowerCase().startsWith(code.number)) score += 1600;
  if (mentionsCode(text, code)) score += 5;
  return score;
}

const NAME_POINTS: Record<Hit, number> = {
  exact: 120,
  plural: 100,
  start: 90,
  shortened: 80,
  inside: 60,
  typo: 50,
};

const DEPARTMENT_POINTS: Record<Hit, number> = {
  exact: 60,
  plural: 0,
  start: 40,
  shortened: 0,
  inside: 0,
  typo: 20,
};

/** What the best of the hits is worth. */
const points = (hits: Hit[], worth: Record<Hit, number>) =>
  Math.max(0, ...hits.map(h => worth[h]));

/**
 * The words against the name, department, tags and description. A word's
 * description points count only when the name lacks it, so a description
 * that repeats a title word cannot lift its course over another titled
 * the same ("calculus" in MA 1022's description, not MA 1021's).
 */
function wordScore(
  vocab: Vocabulary,
  text: CourseText,
  words: string[],
): number {
  if (!words.length) return 0;
  let score = 0;
  // The whole query against the name, word for word ("calc" for
  // "calculus", "intro to programming" for "Introduction To Program
  // Design"); a run with a typo in it counts for less.
  const phrase = phraseInName(vocab, text, words);
  if (text.name.tokens.join(' ') === words.join(' ')) score += 850;
  else if (
    phrase?.at === 0 &&
    words.length > 1 &&
    words.length === text.name.tokens.length
  ) {
    // The whole name, misspelt or shortened: "machine lerning".
    score += 450;
  }
  if (phrase?.at === 0) score += 20;
  if (phrase) score += phrase.typo ? 300 : 400;
  // An acronym spelled out in the name is the same phrase: "AI" for
  // "Artificial Intelligence" ranks with "AI in Writing", not below it.
  if (!phrase && words.length === 1) {
    const at = acronymStart(vocab, words[0], text);
    if (at === 0) score += 20;
    if (at !== -1) score += 400;
  }

  const alone = words.length === 1;
  let wordsInName = 0;
  for (const word of words) {
    const inName = points(nameHits(vocab, text, word, alone), NAME_POINTS);
    if (inName > 0) wordsInName++;
    const department = points(
      departmentHits(vocab, text, word, alone),
      DEPARTMENT_POINTS,
    );
    const tags = wordIn(word, text.tags) ? 30 : 0;

    let description = 0;
    if (inName === 0 && wordIn(word, text.description)) {
      const whole =
        isShort(word) || text.description.tokens.some(t => t.startsWith(word));
      description = whole ? 8 : 3;
    }

    score += inName + department + tags + description;
  }
  if (words.length > 1 && wordsInName === words.length) score += 150;
  // Words written together in the description read as its topic.
  if (words.length > 1 && wordsInName < words.length) {
    const span = descriptionSpan(vocab, text, words);
    if (span === words.length) score += 25;
    else if (isNear(span, words.length)) score += 12;
  }
  return score;
}

/**
 * Among courses matching a word query alike, the ones a student can most
 * likely take first: lower levels (10 a level), undergraduate over
 * graduate (30), and one with an open seat over a full one (25, more than
 * the name starting with the words). Together less than a word's showing
 * in the name, so they reorder equals and never lift a weaker match. The
 * filtered course holds only the matching sections, so the seats are
 * those of the terms searched.
 */
function likelyFit(course: Course): number {
  let score = 0;
  const level = courseLevel(course);
  if (level !== null) score += (9 - Math.min(level, 9)) * 10;
  if (!course.isGraduate) score += 30;
  if (getAllSections(course).some(s => s.seatsAvailable > 0)) score += 25;
  return score;
}

/** Above any word match, as a department code's prefix ranks. */
const DEPARTMENT_SCORE = 2200;

/** See SearchIndex.score. */
export function relevanceScore(
  vocab: Vocabulary,
  course: Course,
  parsed: ParsedQuery,
): number {
  if (!parsed.text) return 0;
  const text = courseText(vocab, course);
  let score: number;

  if (parsed.code) {
    score = codeScore(course, text, parsed.code);
    if (score === 0) return 0;
    // In number order within a tier, as a half-typed code ("cs 2") is a list
    // to read down.
    return score + wordScore(vocab, text, parsed.words) + numberOrder(course);
  } else if (namesDepartment(text, parsed.words)) {
    // Its courses in number order, and nothing else: seats or a short name
    // would scatter the list.
    return DEPARTMENT_SCORE + numberOrder(course);
  } else {
    score = wordScore(vocab, text, parsed.words);
    if (score > 0) score += likelyFit(course);
    if (score === 0 && matchWords(vocab, course, parsed).all) score = 1;
  }

  if (score === 0) return 0;

  // Tie-breaks worth about a point together: open seats, lower-level
  // (introductory) courses, lower numbers within a level, then shorter
  // names, so "Calculus I" leads "Calculus I With Preliminary Review".
  const sections = getAllSections(course);
  if (sections.some(s => s.seatsAvailable > 0)) score += 0.5;
  const level = courseLevel(course);
  if (level !== null) score += (9 - Math.min(level, 9)) * 0.05;
  score += numberOrder(course) * 0.04;
  score += 0.2 / (1 + text.name.text.length / 20);
  return score;
}

/**
 * Below 1, higher for a lower course number, reading the number as four
 * digits so 588 (a graduate 5xx) sorts after 1101.
 */
function numberOrder(course: Course): number {
  const digits = /\d+/.exec(course.number)?.[0];
  return digits ? 1 - Number(digits.slice(0, 4).padEnd(4, '0')) / 10000 : 0;
}
