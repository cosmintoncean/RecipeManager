import type { SnapshotLine } from './types.ts';
import { round } from './format.ts';
import { cleanName, normalizeName } from './normalize.ts';
import { canonicalUnit, convert, fromBase, toBase, unitFamily } from './units.ts';

export interface SourcedLine extends SnapshotLine {
  source: string;
}

export interface AggregatedItem {
  key: string;
  ingredientId: string | null;
  name: string;
  quantity: number | null;
  unit: string;
  categoryId: string | null;
  sourceRecipes: string[];
}

export interface DisplayPreference {
  /** Show 1500 g as 1.5 kg and 1500 ml as 1.5 l. */
  promoteLargeUnits: boolean;
}

const SPOONS = ['tsp', 'tbsp', 'cup'];

/** Amounts a kitchen can actually measure: half spoons, quarter and third cups. */
function isTidy(value: number, unit: string): boolean {
  const steps = unit === 'cup' ? [0, 0.25, 0.5, 0.75, 1 / 3, 2 / 3, 1] : [0, 0.5, 1];
  const rest = value - Math.floor(value);
  return steps.some((f) => Math.abs(rest - f) < 0.005);
}

/** The unit a total is shown in, given the units it was made from. */
function outputUnit(
  family: 'weight' | 'volume',
  base: number,
  used: string[],
  preferred: string | null,
  pref: DisplayPreference,
): string {
  if (preferred && unitFamily(preferred) === family) return canonicalUnit(preferred);
  const inFamily = [...new Set(used.filter((u) => unitFamily(u) === family))];
  if (family === 'volume' && inFamily.length > 0 && inFamily.every((u) => SPOONS.includes(u))) {
    if (inFamily.length === 1) return inFamily[0];
    const largestFirst = [...SPOONS].reverse().filter((u) => inFamily.includes(u));
    return (
      largestFirst.find((u) => fromBase(base, u) >= 1 && isTidy(fromBase(base, u), u)) ??
      largestFirst[largestFirst.length - 1]
    );
  }
  if (pref.promoteLargeUnits && base >= 1000) return family === 'weight' ? 'kg' : 'l';
  if (inFamily.length === 1 && inFamily[0] === 'mg' && base < 1) return 'mg';
  return family === 'weight' ? 'g' : 'ml';
}

interface Group {
  key: string;
  ingredientId: string | null;
  name: string;
  categoryId: string | null;
  preferredUnit: string | null;
  density: number | null;
  lines: SourcedLine[];
}

/**
 * Combines lines into shopping rows. Lines are the same ingredient when they share an ingredient id
 * (or, without one, a normalised name). Quantities are only added within one dimension; weight and
 * volume meet only when the ingredient has its own density.
 */
export function aggregate(lines: SourcedLine[], pref: DisplayPreference = { promoteLargeUnits: true }): AggregatedItem[] {
  const groups = new Map<string, Group>();
  for (const line of lines) {
    const id = line.ingredientId ?? `name:${normalizeName(line.name)}`;
    let group = groups.get(id);
    if (!group) {
      group = {
        key: id,
        ingredientId: line.ingredientId,
        name: cleanName(line.name),
        categoryId: line.categoryId,
        preferredUnit: line.preferredUnit,
        density: line.densityGPerMl,
        lines: [],
      };
      groups.set(id, group);
    }
    group.categoryId ??= line.categoryId;
    group.preferredUnit ??= line.preferredUnit;
    group.density ??= line.densityGPerMl;
    group.lines.push(line);
  }

  const result: AggregatedItem[] = [];
  for (const group of groups.values()) {
    const families = new Set(group.lines.filter((l) => l.quantity !== null).map((l) => unitFamily(l.unit)));
    const merge = !!group.density && group.density > 0 && families.has('weight') && families.has('volume');
    const mergedFamily = group.preferredUnit && unitFamily(group.preferredUnit) === 'volume' ? 'volume' : 'weight';

    const buckets = new Map<string, SourcedLine[]>();
    for (const line of group.lines) {
      const unit = canonicalUnit(line.unit);
      const family = unitFamily(unit);
      let bucket: string;
      if (family === 'taste') bucket = 'taste';
      else if (line.quantity === null) bucket = `unmeasured:${unit}`;
      else if (family === 'weight' || family === 'volume') bucket = merge ? mergedFamily : family;
      else bucket = `unit:${unit}`;
      const list = buckets.get(bucket);
      if (list) list.push(line);
      else buckets.set(bucket, [line]);
    }

    for (const [bucket, members] of buckets) {
      let quantity: number | null = null;
      let unit = canonicalUnit(members[0].unit);
      if (bucket === 'weight' || bucket === 'volume') {
        const baseUnit = bucket === 'weight' ? 'g' : 'ml';
        const base = members.reduce(
          (sum, l) => sum + (convert(l.quantity!, l.unit, baseUnit, group.density) ?? toBase(l.quantity!, l.unit)),
          0,
        );
        unit = outputUnit(bucket, base, members.map((l) => canonicalUnit(l.unit)), group.preferredUnit, pref);
        quantity = round(fromBase(base, unit), 3);
      } else if (bucket.startsWith('unit:')) {
        quantity = round(members.reduce((sum, l) => sum + l.quantity!, 0), 3);
      }
      result.push({
        key: `${group.key}|${bucket}`,
        ingredientId: group.ingredientId,
        name: group.name,
        quantity,
        unit,
        categoryId: group.categoryId,
        sourceRecipes: [...new Set(members.map((l) => l.source))],
      });
    }
  }
  return result.sort((a, b) => a.name.localeCompare(b.name) || a.unit.localeCompare(b.unit));
}
