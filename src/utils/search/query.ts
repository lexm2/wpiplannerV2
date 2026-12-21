import { withProjectAcronyms } from '../degreeProjects';
import { tokenize, numeral, foldText } from './text';
import type { Vocabulary } from './vocabulary';

export interface ParsedQuery {
  /** Lowercased and trimmed, inner whitespace collapsed. */
  text: string;
  /**
   * Its words, split as course text is and with Roman numerals read as
   * digits ("calculus i" and "calculus 1" are the same words). For a code
   * query, the words after the code ("MA 1022 calculus": ["calculus"]).
   */
  words: string[];
  /** Set when the query reads as a course code or number, alone or first. */
  code: { dept: string; number: string } | null;
  /**
   * Distinct words past the first MAX_QUERY_WORDS, left out of the search;
   * absent when none were.
   */
  ignored?: string[];
}

/**
 * Distinct words a query is searched by; any more are ignored. Matching
 * costs a pass over the catalog per word, and no course is about a dozen
 * different things.
 */
export const MAX_QUERY_WORDS = 12;

// "ma1022", "cs21", "cs2", "ds502", "1022"; 2-5 letter departments (IMGD,
// BCB...).
const CODE_RE = /^([a-z]{2,5})?(\d{1,4}[a-z]?)$/;

// A code followed by words: "ma 1022 calculus", "cs-2102 java".
const LEADING_CODE_RE = /^([a-z]{2,5})[\s_.-]*(\d{1,4}[a-z]?)\s+(.+)$/;

/**
 * Short forms no prefix or typo rule reads right: "stats" is no prefix of
 * "statistics", and one typo away from "static" and "statements". Mapped to
 * the shared start of "statistics" and "statistical".
 */
const SHORT_FORMS = new Map([
  ['stat', 'statistic'],
  ['stats', 'statistic'],
]);

/**
 * The code a compact query spells, read the same way however it is written:
 * "MA 1022", "MA-1022", "MA_1022", "ma1022", and "ma1o22" with a letter O
 * typed for a zero.
 */
function readCode(vocab: Vocabulary, compact: string): ParsedQuery['code'] {
  const fixed = compact.replace(
    /^([a-z]{2,5})?([\do]+)([a-z]?)$/,
    (whole, dept: string | undefined, digits: string, tail: string) =>
      /\d/.test(digits)
        ? `${dept ?? ''}${digits.replace(/o/g, '0')}${tail}`
        : whole,
  );
  const m = CODE_RE.exec(fixed);
  if (!m) return null;
  const [, dept, number] = m;
  const digits = number.replace(/\D/g, '').length;
  // A bare number needs three digits; "21" alone is too vague to be a code.
  if (!dept) return digits >= 3 ? { dept: '', number } : null;
  if (digits === 1 && !vocab.knownDepartments.has(dept)) return null;
  return { dept, number };
}

/** The query's distinct words, in order, split from the cap's leftovers. */
function queryWords(text: string): Pick<ParsedQuery, 'words' | 'ignored'> {
  const distinct = [
    ...new Set(
      tokenize(withProjectAcronyms(text)).map(
        t => SHORT_FORMS.get(t) ?? numeral(t),
      ),
    ),
  ];
  if (distinct.length <= MAX_QUERY_WORDS) return { words: distinct };
  return {
    words: distinct.slice(0, MAX_QUERY_WORDS),
    ignored: distinct.slice(MAX_QUERY_WORDS),
  };
}

export function parseQuery(vocab: Vocabulary, query: string): ParsedQuery {
  // Zero-width characters (pasted from web pages) are invisible but split
  // "CS<ZWSP>2102" into two words; a no-break space is already whitespace.
  const text = foldText(query)
    .replace(/\p{Cf}/gu, '')
    .trim()
    .replace(/\s+/g, ' ');
  const code = readCode(vocab, text.replace(/[\s_.-]/g, ''));
  if (code) return { text, words: [], code };
  const lead = LEADING_CODE_RE.exec(text);
  const leadCode = lead ? readCode(vocab, lead[1] + lead[2]) : null;
  if (lead && leadCode) {
    return { text, ...queryWords(lead[3]), code: leadCode };
  }
  return { text, ...queryWords(text), code: null };
}

export type Code = NonNullable<ParsedQuery['code']>;
