import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../src/data/schema.ts';
import { exportBackup, exportRecipes, importRecipes, loadExamples, restoreBackup } from '../src/data/backup.ts';
import { listIngredients, mergeIngredients, saveIngredient } from '../src/data/ingredients.ts';
import { deleteRecipe, listRecipes, saveRecipe } from '../src/data/recipes.ts';
import { listSessions, relink, saveSession, snapshotOf } from '../src/data/sessions.ts';
import { generateShoppingList } from '../src/domain/shopping.ts';
import type { Db } from '../src/data/db.ts';
import type { PlanningSession } from '../src/domain/types.ts';
import { memoryDb } from './memoryDb.ts';

let db: Db;
beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  await loadExamples(db);
});

async function plan(name: string): Promise<PlanningSession> {
  const [recipes, dictionary] = [await listRecipes(db), await listIngredients(db)];
  const planned = recipes.map((r) => ({ id: crypto.randomUUID(), recipeId: r.id, multiplier: 1, snapshot: snapshotOf(r, dictionary) }));
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), name, recipes: planned, items: generateShoppingList(planned), createdAt: now, updatedAt: now };
}

const amounts = (s: PlanningSession) => Object.fromEntries(s.items.map((i) => [i.name, `${i.quantity} ${i.unit}`]));

describe('storage', () => {
  it('migrates once and can run again', async () => {
    await migrate(db);
    expect((await listRecipes(db)).length).toBe(3);
  });

  it('upgrades a database from before source links, keeping its recipes', async () => {
    await db.batch([{ sql: 'ALTER TABLE recipe DROP COLUMN source_url' }, { sql: 'PRAGMA user_version = 1' }]);
    await migrate(db);
    const recipes = await listRecipes(db);
    expect(recipes.map((r) => r.sourceUrl)).toEqual(['', '', '']);
  });

  it('keeps the source link through saving, JSON export and import', async () => {
    const [first] = await listRecipes(db);
    await saveRecipe(db, { ...first, sourceUrl: 'https://www.instagram.com/reel/abc/?igsh=1' });
    const json = await exportRecipes(db, [first.id]);
    const other = memoryDb();
    await migrate(other);
    await importRecipes(other, json);
    expect((await listRecipes(other))[0].sourceUrl).toBe('https://www.instagram.com/reel/abc/');
  });

  it('shares one dictionary entry between recipes', async () => {
    expect((await listIngredients(db)).map((i) => i.canonicalName).filter((n) => n === 'Chicken')).toHaveLength(1);
  });

  it('preserves a saved plan when the recipes change or disappear', async () => {
    await saveSession(db, await plan('Week'));
    const recipes = await listRecipes(db);
    const alfredo = recipes.find((r) => r.name === 'Chicken Alfredo')!;
    await saveRecipe(db, { ...alfredo, ingredients: [{ ...alfredo.ingredients[0], quantity: 9999 }] });
    await deleteRecipe(db, recipes.find((r) => r.name === 'Chicken Soup')!.id);

    const [saved] = await listSessions(db);
    expect(amounts(saved).Chicken).toBe('700 g');
    expect(amounts({ ...saved, items: generateShoppingList(saved.recipes, saved.items) })).toEqual(amounts(saved));
  });

  it('resolves aliases and merges ingredients', async () => {
    const chicken = (await listIngredients(db)).find((i) => i.canonicalName === 'Chicken')!;
    await saveIngredient(db, { ...chicken, aliases: ['Chicken breast'] });
    await importRecipes(db, JSON.stringify({ name: 'Wrap', ingredients: [{ name: 'chicken BREAST', quantity: 100, unit: 'g' }, { name: 'Poultry', quantity: 1, unit: 'g' }] }));
    expect(amounts(await plan('a')).Chicken).toBe('800 g');

    const old = await plan('b');
    const poultry = (await listIngredients(db)).find((i) => i.canonicalName === 'Poultry')!;
    await mergeIngredients(db, chicken.id, poultry.id);
    const dictionary = await listIngredients(db);
    const relinked = old.recipes.map((r) => relink(r, dictionary, true));
    expect(amounts({ ...old, items: generateShoppingList(relinked) }).Chicken).toBe('801 g');
    expect(dictionary.find((i) => i.id === chicken.id)!.aliases).toContain('Poultry');
    await expect(saveIngredient(db, { ...dictionary.find((i) => i.canonicalName === 'Pasta')!, aliases: ['poultry'] })).rejects.toThrow(/already belongs/);
  });

  it('round-trips a full backup', async () => {
    await saveSession(db, await plan('Week'));
    const backup = await exportBackup(db);
    const other = memoryDb();
    await migrate(other);
    await restoreBackup(other, backup);
    expect(await listRecipes(other)).toEqual(await listRecipes(db));
    expect(await listSessions(other)).toEqual(await listSessions(db));
  });

  it('leaves data alone when a restore fails', async () => {
    const broken = JSON.parse(await exportBackup(db));
    broken.tables.recipe_ingredient[0].recipe_id = 'missing';
    await expect(restoreBackup(db, JSON.stringify(broken))).rejects.toThrow();
    await expect(restoreBackup(db, '{"a":1}')).rejects.toThrow(/not a Recipe Manager backup/);
    expect((await listRecipes(db)).length).toBe(3);
  });

  it('round-trips recipes as JSON', async () => {
    const other = memoryDb();
    await migrate(other);
    expect(await importRecipes(other, await exportRecipes(db))).toBe(3);
    expect((await listRecipes(other)).map((r) => r.name)).toEqual((await listRecipes(db)).map((r) => r.name));
  });
});
