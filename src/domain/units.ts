export type Family = 'weight' | 'volume' | 'count' | 'taste' | 'none';

interface UnitDef {
  id: string;
  family: Family;
  /** Size in grams (weight) or millilitres (volume). */
  toBase: number;
  aliases: string[];
  plural?: string;
}

// Spoons and cups use the metric kitchen sizes: 5 ml, 15 ml, 240 ml.
export const UNITS: UnitDef[] = [
  { id: 'g', family: 'weight', toBase: 1, aliases: ['gram', 'grams', 'gr'] },
  { id: 'kg', family: 'weight', toBase: 1000, aliases: ['kilogram', 'kilograms', 'kilo', 'kilos'] },
  { id: 'mg', family: 'weight', toBase: 0.001, aliases: ['milligram', 'milligrams'] },
  { id: 'ml', family: 'volume', toBase: 1, aliases: ['milliliter', 'milliliters', 'millilitre', 'millilitres'] },
  { id: 'l', family: 'volume', toBase: 1000, aliases: ['liter', 'liters', 'litre', 'litres'] },
  { id: 'tsp', family: 'volume', toBase: 5, aliases: ['teaspoon', 'teaspoons', 'tsps'] },
  { id: 'tbsp', family: 'volume', toBase: 15, aliases: ['tablespoon', 'tablespoons', 'tbsps', 'tbs'] },
  { id: 'cup', family: 'volume', toBase: 240, aliases: ['cups'], plural: 'cups' },
  { id: 'piece', family: 'count', toBase: 1, aliases: ['pieces', 'pc', 'pcs'], plural: 'pieces' },
  { id: 'clove', family: 'count', toBase: 1, aliases: ['cloves'], plural: 'cloves' },
  { id: 'slice', family: 'count', toBase: 1, aliases: ['slices'], plural: 'slices' },
  { id: 'pinch', family: 'count', toBase: 1, aliases: ['pinches'], plural: 'pinches' },
  { id: 'handful', family: 'count', toBase: 1, aliases: ['handfuls'], plural: 'handfuls' },
  { id: 'to taste', family: 'taste', toBase: 1, aliases: ['taste'] },
];

const lookup = new Map<string, UnitDef>();
for (const u of UNITS) {
  lookup.set(u.id, u);
  for (const a of u.aliases) lookup.set(a, u);
}

const key = (unit: string) => unit.trim().replace(/\s+/g, ' ').toLowerCase().replace(/\.$/, '');

/** Canonical id for a typed unit. Unknown (custom) units are kept, lower-cased. */
export function canonicalUnit(unit: string): string {
  return lookup.get(key(unit))?.id ?? key(unit);
}

export function isKnownUnit(unit: string): boolean {
  return lookup.has(key(unit));
}

export function unitFamily(unit: string): Family {
  const id = canonicalUnit(unit);
  if (id === '') return 'none';
  return lookup.get(id)?.family ?? 'count';
}

export function toBase(quantity: number, unit: string): number {
  return quantity * (lookup.get(canonicalUnit(unit))?.toBase ?? 1);
}

export function fromBase(base: number, unit: string): number {
  return base / (lookup.get(canonicalUnit(unit))?.toBase ?? 1);
}

/** Converts between compatible units; null when that would be unsafe. */
export function convert(quantity: number, from: string, to: string, densityGPerMl?: number | null): number | null {
  const a = canonicalUnit(from);
  const b = canonicalUnit(to);
  if (a === b) return quantity;
  const fa = unitFamily(a);
  const fb = unitFamily(b);
  if (fa === fb && (fa === 'weight' || fa === 'volume')) return fromBase(toBase(quantity, a), b);
  if (!densityGPerMl || densityGPerMl <= 0) return null;
  if (fa === 'volume' && fb === 'weight') return fromBase(toBase(quantity, a) * densityGPerMl, b);
  if (fa === 'weight' && fb === 'volume') return fromBase(toBase(quantity, a) / densityGPerMl, b);
  return null;
}

export function unitLabel(unit: string, quantity: number | null): string {
  const def = lookup.get(canonicalUnit(unit));
  if (!def) return unit;
  return def.plural && quantity !== null && quantity > 1 ? def.plural : def.id;
}
