import { type Db, type SqlValue, type Statement, stmt } from './db.ts';
import type { Recipe } from '../domain/types.ts';
import { cleanLink } from '../domain/links.ts';
import { listIngredients, listCategories } from './ingredients.ts';
import { emptyRecipe, emptyLine, listRecipes, saveRecipe } from './recipes.ts';

// Parents before children, so restoring respects foreign keys.
const TABLES = [
  'category', 'ingredient', 'ingredient_alias', 'ingredient_distinct', 'recipe', 'recipe_tag', 'recipe_ingredient',
  'planning_session', 'planning_recipe', 'shopping_list_item', 'app_setting',
];

export async function exportBackup(db: Db): Promise<string> {
  const tables: Record<string, unknown[]> = {};
  for (const table of TABLES) tables[table] = await db.all(`SELECT * FROM ${table}`);
  return JSON.stringify({ app: 'recipe-manager', kind: 'backup', version: 1, exportedAt: new Date().toISOString(), tables });
}

/** Replaces everything in one transaction: a bad file leaves the current data as it was. */
export async function restoreBackup(db: Db, json: string): Promise<void> {
  const data = JSON.parse(json) as { app?: string; kind?: string; version?: number; tables?: Record<string, Record<string, SqlValue>[]> };
  if (data.app !== 'recipe-manager' || data.kind !== 'backup' || data.version !== 1 || !data.tables) {
    throw new Error('That file is not a Recipe Manager backup.');
  }
  const statements: Statement[] = [...TABLES].reverse().map((t) => stmt(`DELETE FROM ${t}`));
  for (const table of TABLES) {
    const columns = new Set((await db.all<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name));
    for (const row of data.tables[table] ?? []) {
      // Column names go into the SQL text, so only ones the table really has are allowed.
      const keys = Object.keys(row).filter((k) => columns.has(k));
      statements.push(
        stmt(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...keys.map((k) => row[k])),
      );
    }
  }
  await db.batch(statements);
}

export async function exportRecipes(db: Db, only?: string[]): Promise<string> {
  const [recipes, categories, ingredients] = await Promise.all([listRecipes(db), listCategories(db), listIngredients(db)]);
  return JSON.stringify(
    {
      app: 'recipe-manager',
      kind: 'recipes',
      version: 1,
      recipes: recipes
        .filter((r) => !only || only.includes(r.id))
        .map((r) => ({
          name: r.name,
          description: r.description,
          image: r.image,
          category: categories.find((c) => c.id === r.categoryId)?.name ?? null,
          portions: r.defaultPortions,
          prepTime: r.prepTime,
          cookTime: r.cookTime,
          difficulty: r.difficulty,
          instructions: r.instructions,
          notes: r.notes,
          sourceUrl: r.sourceUrl,
          tags: r.tags,
          ingredients: r.ingredients.map((l) => ({
            name: l.displayName,
            canonicalName: ingredients.find((i) => i.id === l.ingredientId)?.canonicalName,
            quantity: l.quantity,
            unit: l.unit,
            preparation: l.preparation,
            notes: l.notes,
          })),
        })),
    },
    null,
    2,
  );
}

const text = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Adds recipes from a JSON export (or a plain array). Returns how many were added. */
export async function importRecipes(db: Db, json: string): Promise<number> {
  const data = JSON.parse(json);
  const source = list(Array.isArray(data) ? data : (data?.recipes ?? [data])) as Record<string, unknown>[];
  const categories = await listCategories(db);
  const recipes: Recipe[] = source.map((raw) => {
    if (!raw || !text(raw.name).trim()) throw new Error('Every imported recipe needs a "name".');
    const image = text(raw.image);
    return {
      ...emptyRecipe(),
      name: text(raw.name),
      description: text(raw.description),
      image: image.startsWith('data:image/') ? image : null,
      categoryId: categories.find((c) => c.type === 'recipe' && c.name === raw.category)?.id ?? null,
      defaultPortions: num(raw.portions) || 2,
      prepTime: num(raw.prepTime),
      cookTime: num(raw.cookTime),
      difficulty: (['Easy', 'Medium', 'Hard'] as const).find((d) => d === raw.difficulty) ?? '',
      instructions: list(raw.instructions).map(text),
      notes: text(raw.notes),
      sourceUrl: cleanLink(text(raw.sourceUrl)),
      tags: list(raw.tags).map(text),
      ingredients: (list(raw.ingredients) as Record<string, unknown>[]).map((l) => ({
        ...emptyLine(),
        displayName: text(l?.name),
        quantity: num(l?.quantity) || null,
        unit: text(l?.unit),
        preparation: text(l?.preparation),
        notes: text(l?.notes),
      })),
    };
  });
  for (const recipe of recipes) await saveRecipe(db, recipe);
  return recipes.length;
}

/** The three recipes from the original brief, for trying the app out. */
export async function loadExamples(db: Db): Promise<number> {
  const recipe = (name: string, portions: number, category: string, prep: number, cook: number, description: string,
    ingredients: [number, string, string][], instructions: string[]) => ({
    name, portions, category, prepTime: prep, cookTime: cook, description, instructions, tags: ['example'],
    ingredients: ingredients.map(([quantity, unit, n]) => ({ name: n, quantity, unit })),
  });
  return importRecipes(db, JSON.stringify([
    recipe('Chicken Alfredo', 2, 'Dinner', 10, 20, 'Creamy pasta with seared chicken and parmesan.',
      [[300, 'g', 'Chicken'], [200, 'g', 'Pasta'], [200, 'ml', 'Cream'], [50, 'g', 'Parmesan']],
      ['Boil the pasta in salted water.', 'Brown the chicken in a wide pan.', 'Add the cream and parmesan, then toss with the pasta.']),
    recipe('Chicken Soup', 4, 'Soup', 15, 45, 'A simple, warming pot of soup.',
      [[400, 'g', 'Chicken'], [200, 'g', 'Carrots'], [150, 'g', 'Onions'], [2, 'tbsp', 'Olive oil']],
      ['Soften the onions and carrots in the oil.', 'Add the chicken and cover with water.', 'Simmer until tender, then shred the chicken.']),
    recipe('Pasta Bake', 3, 'Dinner', 10, 30, 'Oven-baked pasta with a golden cheese top.',
      [[250, 'g', 'Pasta'], [100, 'g', 'Parmesan'], [150, 'ml', 'Cream']],
      ['Cook the pasta until just firm.', 'Mix with the cream and half the parmesan.', 'Top with the rest and bake at 200 °C until golden.']),
  ]));
}
