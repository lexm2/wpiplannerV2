/**
 * I-IV as course names number their sequels. A Map, not an object literal:
 * the keys are user text, and "constructor" must not find Object's.
 */
const NUMERALS = new Map([
  ['i', '1'],
  ['ii', '2'],
  ['iii', '3'],
  ['iv', '4'],
]);

export const numeral = (token: string) => NUMERALS.get(token) ?? token;

/** Accents as combining marks, once a string is decomposed (NFD). */
const MARKS = /\p{M}+/gu;

/** The text without its accents: "Néel" to "Neel". Case is kept. */
export const stripMarks = (text: string) =>
  // Plain ASCII, nearly all of the catalog, skips the normalization.
  /[^\p{ASCII}]/u.test(text) ? text.normalize('NFD').replace(MARKS, '') : text;

/**
 * Text as search compares it: lowercased and without accents, so "Néel",
 * "NEEL" and "neel" are one word. Course text, section text and queries all
 * pass through it; so should anything else matched against them.
 */
export const foldText = (text: string) => stripMarks(text.toLowerCase());

/** Whether a query has any letter or digit to search for; "(" or an emoji has none. */
export const hasSearchableText = (query: string) => /[\p{L}\p{N}]/u.test(query);

const TOKEN_SPLIT = /[^a-z0-9+#]+/;

export const tokenize = (text: string) =>
  text.split(TOKEN_SPLIT).filter(Boolean);

/**
 * Words this short match only whole words, never inside one; in a course or
 * department name, also the start of one (startsToken).
 */
const SHORT_WORD = 3;

export const isShort = (word: string) => word.length <= SHORT_WORD;

export const isPlural = (word: string, token: string) =>
  token.startsWith(word) && /^e?s$/.test(token.slice(word.length));

/** A free text folded (foldText) and split into words, once for many words. */
export interface FoldedText {
  text: string;
  tokens: string[];
}

/**
 * `word` appears in a text: anywhere for a longer word, as a whole token or
 * its plural for a short one, so "ai" is not found in "aircraft".
 */
export function wordIn(word: string, { text, tokens }: FoldedText): boolean {
  return isShort(word)
    ? tokens.some(t => t === word || isPlural(word, t))
    : text.includes(word);
}

export function foldWords(text: string): FoldedText {
  const folded = foldText(text);
  return { text: folded, tokens: tokenize(folded) };
}

const asFolded = (text: string | FoldedText) =>
  typeof text === 'string' ? foldWords(text) : text;

/**
 * Whether `word` (a query word, already folded) occurs in a free text such
 * as a section's instructors and rooms, by the same rule as course text:
 * whole words only when short. The text is folded here if it is not yet.
 */
export function textHasWord(text: string | FoldedText, word: string): boolean {
  return wordIn(word, asFolded(text));
}

/**
 * Whether `word` occurs in instructor names: a short word as the start of a
 * name ("Li" finds Li and Lin, not Elizabeth), a longer one anywhere.
 * Accents aside: "Neel" finds "EJ Néel".
 */
export function namesHaveWord(
  names: string | FoldedText,
  word: string,
): boolean {
  const folded = asFolded(names);
  return isShort(word)
    ? folded.tokens.some(t => t.startsWith(word))
    : folded.text.includes(word);
}
