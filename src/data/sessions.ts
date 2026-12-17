import { type Db, stmt } from './db.ts';
import type { Ingredient, PlanningRecipe, PlanningSession, Recipe, RecipeSnapshot, ShoppingItem } from '../domain/types.ts';
import { resolveIngredient } from '../domain/matching.ts';

/** Freezes a recipe and the ingredient facts its calculation depends on. */
export function snapshotOf(recipe: Recipe, dictionary: Ingredient[]): RecipeSnapshot {
  return {
    recipeId: recipe.id,
    name: recipe.name,
    portions: recipe.defaultPortions,
    lines: recipe.ingredients.map((line) => {
      const known =
        dictionary.find((i) => i.id === line.ingredientId) ?? resolveIngredient(line.displayName, dictionary);
      return {
        ingredientId: known?.id ?? null,
        name: known?.canonicalName ?? line.displayName,
        quantity: line.quantity,
        unit: line.unit,
        categoryId: known?.categoryId ?? null,
        preferredUnit: known?.preferredUnit ?? null,
        densityGPerMl: known?.densityGPerMl ?? null,
      };
    }),
  };
}

/**
 * Re-reads ingredient facts from the dictionary. With `onlyMissing`, only lines whose ingredient was
 * merged away or deleted are relinked; otherwise names, categories and densities are refreshed too.
 * Quantities and units stay as they were.
 */
export function relink(recipe: PlanningRecipe, dictionary: Ingredient[], onlyMissing: boolean): PlanningRecipe {
  const lines = recipe.snapshot.lines.map((line) => {
    const current = dictionary.find((i) => i.id === line.ingredientId);
    if (current && onlyMissing) return line;
    const known = current ?? resolveIngredient(line.name, dictionary);
    if (!known) return { ...line, ingredientId: null };
    return {
      ...line,
      ingredientId: known.id,
      name: known.canonicalName,
      categoryId: known.categoryId,
      preferredUnit: known.preferredUnit,
      densityGPerMl: known.densityGPerMl,
    };
  });
  return { ...recipe, snapshot: { ...recipe.snapshot, lines } };
}

interface ItemRow extends Omit<ShoppingItem, 'purchased' | 'manual' | 'removed' | 'sourceRecipes'> {
  sessionId: string;
  purchased: number;
  manual: number;
  removed: number;
  sourceRecipes: string;
}

export async function listSessions(db: Db): Promise<PlanningSession[]> {
  const [sessions, recipes, items] = await Promise.all([
    db.all<{ id: string; name: string; createdAt: string; updatedAt: string }>(
      `SELECT id, name, created_at AS createdAt, updated_at AS updatedAt FROM planning_session
       ORDER BY updated_at DESC`,
    ),
    db.all<{ id: string; sessionId: string; recipeId: string | null; multiplier: number; snapshot: string }>(
      `SELECT id, session_id AS sessionId, recipe_id AS recipeId, multiplier, recipe_snapshot AS snapshot
       FROM planning_recipe ORDER BY sort_order`,
    ),
    db.all<ItemRow>(
      `SELECT id, session_id AS sessionId, ingredient_id AS ingredientId, display_name AS name, quantity, unit,
       category_id AS categoryId, purchased, notes, source_recipes AS sourceRecipes, manual, removed,
       item_key AS key, generated_quantity AS generatedQuantity, generated_unit AS generatedUnit
       FROM shopping_list_item`,
    ),
  ]);
  return sessions.map((s) => ({
    ...s,
    recipes: recipes
      .filter((r) => r.sessionId === s.id)
      .map(({ sessionId: _, snapshot, ...r }) => ({ ...r, snapshot: JSON.parse(snapshot) as RecipeSnapshot })),
    items: items
      .filter((i) => i.sessionId === s.id)
      .map(({ sessionId: _, ...i }) => ({
        ...i,
        purchased: !!i.purchased,
        manual: !!i.manual,
        removed: !!i.removed,
        sourceRecipes: JSON.parse(i.sourceRecipes) as string[],
      })),
  }));
}

/** `used` marks the planned recipes as recently used; ticking items off should not. */
export async function saveSession(db: Db, session: PlanningSession, { used = false } = {}): Promise<void> {
  const now = new Date().toISOString();
  await db.batch([
    stmt(
      `INSERT INTO planning_session (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`,
      session.id, session.name.trim() || 'Shopping list', session.createdAt, now,
    ),
    stmt('DELETE FROM planning_recipe WHERE session_id = ?', session.id),
    stmt('DELETE FROM shopping_list_item WHERE session_id = ?', session.id),
    ...session.recipes.map((r, i) =>
      stmt(
        `INSERT INTO planning_recipe (id, session_id, recipe_id, recipe_name_snapshot, original_portions,
         target_portions, multiplier, recipe_snapshot, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        r.id, session.id, r.recipeId, r.snapshot.name, r.snapshot.portions, r.snapshot.portions * r.multiplier,
        r.multiplier, JSON.stringify(r.snapshot), i,
      ),
    ),
    ...session.items.map((i) =>
      stmt(
        `INSERT INTO shopping_list_item (id, session_id, ingredient_id, display_name, quantity, unit, category_id,
         purchased, notes, source_recipes, manual, removed, item_key, generated_quantity, generated_unit)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        i.id, session.id, i.ingredientId, i.name, i.quantity, i.unit, i.categoryId, i.purchased ? 1 : 0, i.notes,
        JSON.stringify(i.sourceRecipes), i.manual ? 1 : 0, i.removed ? 1 : 0, i.key, i.generatedQuantity,
        i.generatedUnit,
      ),
    ),
    ...session.recipes
      .filter((r) => used && r.recipeId)
      .map((r) => stmt('UPDATE recipe SET last_used_at = ? WHERE id = ?', now, r.recipeId)),
  ]);
}

export async function deleteSession(db: Db, id: string): Promise<void> {
  await db.batch([stmt('DELETE FROM planning_session WHERE id = ?', id)]);
}
