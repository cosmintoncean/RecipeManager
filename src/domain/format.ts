import { canonicalUnit, unitFamily, unitLabel } from './units.ts';

const FRACTIONS: [number, string][] = [
  [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾'],
];

export function round(n: number, places = 3): number {
  const f = 10 ** places;
  return Math.round((n + Number.EPSILON) * f) / f;
}

/** Fractions for spoons, cups and counts; decimals for metric units. */
export function formatNumber(n: number, unit = ''): string {
  const id = canonicalUnit(unit);
  const metric = ['g', 'kg', 'mg', 'ml', 'l'].includes(id);
  if (!metric) {
    const whole = Math.floor(n + 0.005);
    const rest = n - whole;
    if (Math.abs(rest) < 0.01) return String(whole);
    const match = FRACTIONS.find(([v]) => Math.abs(rest - v) < 0.01);
    if (match) return whole > 0 ? `${whole}${match[1]}` : match[1];
  }
  const places = n >= 100 && (id === 'g' || id === 'ml') ? 0 : n >= 10 ? 1 : 2;
  const shown = round(n, places);
  return String(shown === 0 && n > 0 ? round(n, 3) : shown);
}

export function formatQuantity(quantity: number | null, unit: string): string {
  if (unitFamily(unit) === 'taste') return 'to taste';
  if (quantity === null) return unit ? unitLabel(unit, null) : '';
  const label = unit ? ` ${unitLabel(unit, quantity)}` : '';
  return `${formatNumber(quantity, unit)}${label}`;
}

/** Accepts "1.5", "1,5", "1/2", "1 1/2" and "½". Returns null for anything else. */
export function parseQuantity(text: string): number | null {
  const glyphs: Record<string, string> = { '⅛': '1/8', '¼': '1/4', '⅓': '1/3', '½': '1/2', '⅔': '2/3', '¾': '3/4' };
  const t = text.trim().replace(',', '.').replace(/[⅛¼⅓½⅔¾]/g, (g) => ` ${glyphs[g]}`).trim();
  if (!t) return null;
  const fraction = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(t);
  if (fraction) {
    const den = Number(fraction[3]);
    return den === 0 ? null : Number(fraction[1] ?? 0) + Number(fraction[2]) / den;
  }
  return /^(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : null;
}
