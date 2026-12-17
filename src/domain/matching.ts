import type { Ingredient } from './types.ts';
import { normalizeName } from './normalize.ts';

/** Exact match on canonical name or alias. Anything looser is only ever a suggestion. */
export function resolveIngredient(name: string, dictionary: Ingredient[]): Ingredient | null {
  const key = normalizeName(name);
  if (!key) return null;
  return (
    dictionary.find((i) => normalizeName(i.canonicalName) === key) ??
    dictionary.find((i) => i.aliases.some((a) => normalizeName(a) === key)) ??
    null
  );
}

const DESCRIPTORS = new Set(['fresh', 'large', 'small', 'medium', 'ripe', 'raw', 'organic', 'whole']);

function singular(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && /(oes|ches|shes|xes)$/.test(word)) return word.slice(0, -2);
  if (word.length > 2 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function looseKey(name: string): string {
  const words = normalizeName(name).split(' ');
  const core = words.filter((w) => !DESCRIPTORS.has(w));
  return (core.length ? core : words).map(singular).join(' ');
}

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Pairs that look alike (plural, "fresh …"). The user decides; nothing is merged here. */
export function suggestDuplicates(dictionary: Ingredient[], distinct: Set<string>): [Ingredient, Ingredient][] {
  const buckets = new Map<string, Ingredient[]>();
  for (const ingredient of dictionary) {
    const key = looseKey(ingredient.canonicalName);
    buckets.set(key, [...(buckets.get(key) ?? []), ingredient]);
  }
  const pairs: [Ingredient, Ingredient][] = [];
  for (const group of buckets.values()) {
    for (let a = 0; a < group.length; a++) {
      for (let b = a + 1; b < group.length; b++) {
        if (!distinct.has(pairKey(group[a].id, group[b].id))) pairs.push([group[a], group[b]]);
      }
    }
  }
  return pairs;
}
