/**
 * Validation Engine - Word validation and normalization
 */

import type { ValidWordList } from '../types/game.types';

// The dictionaries are large (about 5 MB together), so each length is its own file
// that is downloaded only when a word of that length is in play. Today's word
// length is known as soon as the word arrives, so its list loads in parallel with
// the rest of the page.
const loaders: Record<number, () => Promise<{ default: unknown }>> = {
  5: () => import('../data/words/valid_5_letter.json'),
  6: () => import('../data/words/valid_6_letter.json'),
  7: () => import('../data/words/valid_7_letter.json'),
  8: () => import('../data/words/valid_8_letter.json'),
  9: () => import('../data/words/valid_9_letter.json'),
  10: () => import('../data/words/valid_10_letter.json'),
  11: () => import('../data/words/valid_11_letter.json'),
  12: () => import('../data/words/valid_12_letter.json'),
};

const validWordSets: Record<number, Set<string>> = {};
const loading: Record<number, Promise<void>> = {};

/** True once the dictionary for this length is in memory. */
export function isWordListReady(length: number): boolean {
  return validWordSets[length] !== undefined;
}

/** Start (or await) loading the dictionary for a word length. Safe to call many times. */
export function preloadWordList(length: number): Promise<void> {
  if (validWordSets[length]) return Promise.resolve();
  const load = loaders[length];
  if (!load) return Promise.resolve();
  if (!loading[length]) {
    loading[length] = load()
      .then((mod) => {
        validWordSets[length] = new Set((mod.default as ValidWordList).words);
      })
      .catch(() => {
        delete loading[length]; // allow a retry on the next call
      });
  }
  return loading[length];
}

/**
 * Check if a word is valid for the given length
 */
export function isValidWord(word: string, length: number): boolean {
  const normalized = word.toLowerCase().trim();
  const wordSet = validWordSets[length];

  if (!wordSet) {
    // The list is still downloading (or failed). Never reject a real word because of
    // that: accept it now, and make sure the list is on its way for the next guess.
    void preloadWordList(length);
    return loaders[length] !== undefined;
  }

  return wordSet.has(normalized);
}

/**
 * Normalize a word to uppercase and trimmed
 */
export function normalizeWord(word: string): string {
  return word.toUpperCase().trim();
}

/**
 * Check if word matches expected length
 */
export function checkWordLength(word: string, expectedLength: number): boolean {
  return word.length === expectedLength;
}

/**
 * Get the valid word list for a given length
 */
export function getValidWords(length: number): string[] {
  const wordSet = validWordSets[length];
  return wordSet ? Array.from(wordSet) : [];
}

/**
 * Get count of valid words for a length
 */
export function getValidWordCount(length: number): number {
  const wordSet = validWordSets[length];
  return wordSet ? wordSet.size : 0;
}
