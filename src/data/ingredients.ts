import { type Db, type Statement, stmt } from './db.ts';
import type { Category, Ingredient } from '../domain/types.ts';
import { cleanName, normalizeName } from '../domain/normalize.ts';
import { pairKey, resolveIngredient } from '../domain/matching.ts';
import { guessCategory } from '../domain/categoryGuess.ts';

export async function listCategories(db: Db): Promise<Category[]> {
  return db.all<Category>('SELECT id, name, type, sort_order AS sortOrder FROM category ORDER BY type, sort_order, name');
}

export async function addRecipeCategory(db: Db, name: string): Promise<void> {
  const clean = cleanName(name);
  if (!clean) return;
  await db.batch([
    stmt(
      `INSERT OR IGNORE INTO category (id, name, type, sort_order)
       SELECT ?, ?, 'recipe', COALESCE(MAX(sort_order), 0) + 1 FROM category WHERE type = 'recipe'`,
      crypto.randomUUID(), clean,
    ),
  ]);
}

export async function deleteRecipeCategory(db: Db, id: string): Promise<void> {
  await db.batch([stmt(`DELETE FROM category WHERE id = ? AND type = 'recipe'`, id)]);
}

export async function listIngredients(db: Db): Promise<Ingredient[]> {
  const [rows, aliases] = await Promise.all([
    db.all<Omit<Ingredient, 'aliases'>>(
      `SELECT id, canonical_name AS canonicalName, category_id AS categoryId, preferred_unit AS preferredUnit,
       density_g_per_ml AS densityGPerMl, notes FROM ingredient ORDER BY normalized_name`,
    ),
    db.all<{ ingredient_id: string; alias: string }>('SELECT ingredient_id, alias FROM ingredient_alias ORDER BY alias'),
  ]);
  return rows.map((r) => ({ ...r, aliases: aliases.filter((a) => a.ingredient_id === r.id).map((a) => a.alias) }));
}

export function newIngredient(name: string): Ingredient {
  return {
    id: crypto.randomUUID(),
    canonicalName: cleanName(name),
    categoryId: `ingredient:${guessCategory(name)}`,
    preferredUnit: null,
    densityGPerMl: null,
    notes: '',
    aliases: [],
  };
}

export const insertIngredient = (i: Ingredient): Statement =>
  stmt(
    `INSERT INTO ingredient (id, canonical_name, normalized_name, category_id, preferred_unit, density_g_per_ml, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    i.id, i.canonicalName, normalizeName(i.canonicalName), i.categoryId, i.preferredUnit, i.densityGPerMl, i.notes,
  );

/** Creates or updates one dictionary entry, refusing names that already belong to another. */
export async function saveIngredient(db: Db, ingredient: Ingredient): Promise<void> {
  const name = cleanName(ingredient.canonicalName);
  if (!name) throw new Error('Give the ingredient a name.');
  const others = (await listIngredients(db)).filter((i) => i.id !== ingredient.id);
  const aliases = new Map<string, string>();
  for (const alias of ingredient.aliases.map(cleanName).filter(Boolean)) {
    if (normalizeName(alias) !== normalizeName(name)) aliases.set(normalizeName(alias), alias);
  }
  for (const candidate of [name, ...aliases.values()]) {
    const clash = resolveIngredient(candidate, others);
    if (clash) throw new Error(`"${candidate}" already belongs to ${clash.canonicalName}. Merge the two instead.`);
  }
  const density = ingredient.densityGPerMl && ingredient.densityGPerMl > 0 ? ingredient.densityGPerMl : null;
  const exists = (await db.all('SELECT 1 FROM ingredient WHERE id = ?', [ingredient.id])).length > 0;
  await db.batch([
    exists
      ? stmt(
          `UPDATE ingredient SET canonical_name = ?, normalized_name = ?, category_id = ?, preferred_unit = ?,
           density_g_per_ml = ?, notes = ? WHERE id = ?`,
          name, normalizeName(name), ingredient.categoryId, ingredient.preferredUnit, density, ingredient.notes,
          ingredient.id,
        )
      : insertIngredient({ ...ingredient, canonicalName: name, densityGPerMl: density }),
    stmt('DELETE FROM ingredient_alias WHERE ingredient_id = ?', ingredient.id),
    ...[...aliases].map(([normalized, alias]) =>
      stmt('INSERT INTO ingredient_alias (id, ingredient_id, alias, normalized_alias) VALUES (?, ?, ?, ?)',
        crypto.randomUUID(), ingredient.id, alias, normalized),
    ),
  ]);
}

export async function setIngredientCategory(db: Db, id: string, categoryId: string): Promise<void> {
  await db.batch([stmt('UPDATE ingredient SET category_id = ? WHERE id = ?', categoryId, id)]);
}

/** Folds `removeId` into `keepId`; the removed name becomes an alias. Quantities are not touched. */
export async function mergeIngredients(db: Db, keepId: string, removeId: string): Promise<void> {
  if (keepId === removeId) return;
  const all = await listIngredients(db);
  const keep = all.find((i) => i.id === keepId);
  const remove = all.find((i) => i.id === removeId);
  if (!keep || !remove) throw new Error('That ingredient no longer exists.');
  const alias = (name: string) =>
    stmt('INSERT OR IGNORE INTO ingredient_alias (id, ingredient_id, alias, normalized_alias) VALUES (?, ?, ?, ?)',
      crypto.randomUUID(), keepId, name, normalizeName(name));
  await db.batch([
    stmt('UPDATE recipe_ingredient SET ingredient_id = ? WHERE ingredient_id = ?', keepId, removeId),
    stmt('UPDATE shopping_list_item SET ingredient_id = ? WHERE ingredient_id = ?', keepId, removeId),
    stmt('UPDATE ingredient_alias SET ingredient_id = ? WHERE ingredient_id = ?', keepId, removeId),
    stmt('DELETE FROM ingredient WHERE id = ?', removeId),
    alias(remove.canonicalName),
    stmt(
      `UPDATE ingredient SET preferred_unit = COALESCE(preferred_unit, ?),
       density_g_per_ml = COALESCE(density_g_per_ml, ?) WHERE id = ?`,
      remove.preferredUnit, remove.densityGPerMl, keepId,
    ),
  ]);
}

export async function deleteIngredient(db: Db, id: string): Promise<void> {
  const [used] = await db.all<{ n: number }>('SELECT COUNT(*) AS n FROM recipe_ingredient WHERE ingredient_id = ?', [id]);
  if (used.n > 0) throw new Error(`This ingredient is used in ${used.n} recipe line(s). Merge it into another instead.`);
  await db.batch([stmt('DELETE FROM ingredient WHERE id = ?', id)]);
}

export async function listDistinctPairs(db: Db): Promise<Set<string>> {
  const rows = await db.all<{ a_id: string; b_id: string }>('SELECT a_id, b_id FROM ingredient_distinct');
  return new Set(rows.map((r) => pairKey(r.a_id, r.b_id)));
}

export async function markDifferent(db: Db, a: string, b: string): Promise<void> {
  const [first, second] = pairKey(a, b).split('|');
  await db.batch([stmt('INSERT OR IGNORE INTO ingredient_distinct (a_id, b_id) VALUES (?, ?)', first, second)]);
}
