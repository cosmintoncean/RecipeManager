import { type Db, type Statement, stmt } from './db.ts';
import type { Ingredient, Recipe, RecipeIngredient } from '../domain/types.ts';
import { cleanName } from '../domain/normalize.ts';
import { resolveIngredient } from '../domain/matching.ts';
import { canonicalUnit, unitFamily } from '../domain/units.ts';
import { cleanLink } from '../domain/links.ts';
import { validateRecipe } from '../domain/validation.ts';
import { insertIngredient, listIngredients, newIngredient } from './ingredients.ts';

export function emptyLine(): RecipeIngredient {
  return { id: crypto.randomUUID(), ingredientId: null, displayName: '', quantity: null, unit: '', preparation: '', notes: '' };
}

export function emptyRecipe(): Recipe {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(), name: '', description: '', image: null, categoryId: null, defaultPortions: 2,
    prepTime: null, cookTime: null, difficulty: '', instructions: [''], notes: '', sourceUrl: '', tags: [],
    ingredients: [emptyLine()], createdAt: now, updatedAt: now, lastUsedAt: null,
  };
}

interface RecipeRow extends Omit<Recipe, 'instructions' | 'tags' | 'ingredients'> {
  instructions: string;
}

export async function listRecipes(db: Db): Promise<Recipe[]> {
  const [rows, tags, lines] = await Promise.all([
    db.all<RecipeRow>(
      `SELECT id, name, description, image, category_id AS categoryId, default_portions AS defaultPortions,
       prep_time AS prepTime, cook_time AS cookTime, difficulty, instructions, notes, source_url AS sourceUrl,
       created_at AS createdAt, updated_at AS updatedAt, last_used_at AS lastUsedAt FROM recipe`,
    ),
    db.all<{ recipe_id: string; tag: string }>('SELECT recipe_id, tag FROM recipe_tag ORDER BY tag'),
    db.all<RecipeIngredient & { recipeId: string }>(
      `SELECT id, recipe_id AS recipeId, ingredient_id AS ingredientId, display_name AS displayName, quantity, unit,
       preparation, notes FROM recipe_ingredient ORDER BY sort_order`,
    ),
  ]);
  return rows.map((row) => ({
    ...row,
    instructions: JSON.parse(row.instructions) as string[],
    tags: tags.filter((t) => t.recipe_id === row.id).map((t) => t.tag),
    ingredients: lines.filter((l) => l.recipeId === row.id).map(({ recipeId: _, ...line }) => line),
  }));
}

/** Saves a recipe, linking every ingredient line to the dictionary (adding new names to it). */
export async function saveRecipe(db: Db, recipe: Recipe): Promise<void> {
  const errors = validateRecipe(recipe);
  if (errors.length) throw new Error(errors.join(' '));
  const dictionary: Ingredient[] = await listIngredients(db);
  const statements: Statement[] = [];
  const lines = recipe.ingredients
    .filter((l) => cleanName(l.displayName))
    .map((line) => {
      let match = resolveIngredient(line.displayName, dictionary);
      if (!match) {
        match = newIngredient(line.displayName);
        dictionary.push(match);
        statements.push(insertIngredient(match));
      }
      const unit = canonicalUnit(line.unit);
      return { ...line, unit, ingredientId: match.id, quantity: unitFamily(unit) === 'taste' ? null : line.quantity };
    });

  const tags = [...new Set(recipe.tags.map((t) => cleanName(t).toLowerCase()).filter(Boolean))];
  statements.push(
    stmt(
      `INSERT INTO recipe (id, name, description, image, category_id, default_portions, prep_time, cook_time, difficulty,
       instructions, notes, created_at, updated_at, last_used_at, source_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, description = excluded.description, image = excluded.image,
       category_id = excluded.category_id, default_portions = excluded.default_portions, prep_time = excluded.prep_time,
       cook_time = excluded.cook_time, difficulty = excluded.difficulty, instructions = excluded.instructions,
       notes = excluded.notes, source_url = excluded.source_url, updated_at = excluded.updated_at`,
      recipe.id, cleanName(recipe.name), recipe.description.trim(), recipe.image, recipe.categoryId,
      recipe.defaultPortions, recipe.prepTime, recipe.cookTime, recipe.difficulty,
      JSON.stringify(recipe.instructions.map((s) => s.trim()).filter(Boolean)), recipe.notes.trim(),
      recipe.createdAt, new Date().toISOString(), recipe.lastUsedAt, cleanLink(recipe.sourceUrl),
    ),
    stmt('DELETE FROM recipe_tag WHERE recipe_id = ?', recipe.id),
    ...tags.map((tag) => stmt('INSERT INTO recipe_tag (recipe_id, tag) VALUES (?, ?)', recipe.id, tag)),
    stmt('DELETE FROM recipe_ingredient WHERE recipe_id = ?', recipe.id),
    ...lines.map((l, i) =>
      stmt(
        `INSERT INTO recipe_ingredient (id, recipe_id, ingredient_id, display_name, quantity, unit, preparation, notes,
         sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        l.id, recipe.id, l.ingredientId, cleanName(l.displayName), l.quantity, l.unit, l.preparation.trim(),
        l.notes.trim(), i,
      ),
    ),
  );
  await db.batch(statements);
}

export function duplicateOf(recipe: Recipe): Recipe {
  const now = new Date().toISOString();
  return {
    ...recipe,
    id: crypto.randomUUID(),
    name: `${recipe.name} (copy)`,
    ingredients: recipe.ingredients.map((l) => ({ ...l, id: crypto.randomUUID() })),
    createdAt: now,
    updatedAt: now,
    lastUsedAt: null,
  };
}

export async function deleteRecipe(db: Db, id: string): Promise<void> {
  await db.batch([stmt('DELETE FROM recipe WHERE id = ?', id)]);
}
