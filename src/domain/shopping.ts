import type { PlanningRecipe, ShoppingItem } from './types.ts';
import { aggregate, type DisplayPreference, type SourcedLine } from './aggregation.ts';
import { scaleLines } from './scaling.ts';
import { convert } from './units.ts';

export function planLines(recipes: PlanningRecipe[]): SourcedLine[] {
  return recipes.flatMap((planned) =>
    scaleLines(planned.snapshot.lines, planned.multiplier).map((line) => ({ ...line, source: planned.snapshot.name })),
  );
}

/**
 * Builds the list for a plan. With a previous list, the user's work survives: ticks, notes,
 * manual items, removals and edited quantities.
 */
export function generateShoppingList(
  recipes: PlanningRecipe[],
  previous: ShoppingItem[] = [],
  pref?: DisplayPreference,
  newId: () => string = () => crypto.randomUUID(),
): ShoppingItem[] {
  const old = new Map(previous.filter((i) => !i.manual).map((i) => [i.key, i]));
  const generated = aggregate(planLines(recipes), pref).map((row): ShoppingItem => {
    const before = old.get(row.key);
    const item: ShoppingItem = {
      ...row,
      id: before?.id ?? newId(),
      purchased: false,
      notes: before?.notes ?? '',
      manual: false,
      removed: false,
      generatedQuantity: row.quantity,
      generatedUnit: row.unit,
    };
    if (!before) return item;

    // The new total, expressed in the unit the old total was calculated in.
    const now =
      row.quantity === null ? null : (convert(row.quantity, row.unit, before.generatedUnit) ?? Number.NaN);
    const was = before.generatedQuantity;
    const unchanged = now === was || (now !== null && was !== null && Math.abs(now - was) < 0.001);
    const needsMore = now !== null && was !== null && now > was + 0.001;

    // Something already bought stays bought unless the plan now needs more of it.
    item.purchased = before.purchased && !needsMore;
    if (unchanged) {
      item.removed = before.removed;
      item.quantity = before.quantity;
      item.unit = before.unit;
      item.categoryId = before.categoryId;
      item.generatedQuantity = before.generatedQuantity;
      item.generatedUnit = before.generatedUnit;
    }
    return item;
  });
  return [...generated, ...previous.filter((i) => i.manual)];
}
