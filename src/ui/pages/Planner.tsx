import { useState } from 'react';
import { EMPTY_DRAFT, useApp } from '../store.tsx';
import { Button, Empty, IconButton, PageHeader } from '../components/kit.tsx';
import { Scaler } from '../components/Scaler.tsx';
import { RecipeImage } from '../components/RecipeImage.tsx';
import { filterRecipes } from './Recipes.tsx';
import { relink, saveSession, snapshotOf } from '../../data/sessions.ts';
import { generateShoppingList } from '../../domain/shopping.ts';
import { withCurrentCategories } from './ShoppingList.tsx';
import type { PlanningRecipe, PlanningSession, RecipeSnapshot } from '../../domain/types.ts';

/** The parts of a snapshot that change a calculation. */
const essence = (s: RecipeSnapshot) =>
  JSON.stringify([s.name, s.portions, s.lines.map((l) => [l.ingredientId, l.quantity, l.unit])]);

export function Planner() {
  const { data, draft, setDraft, addToPlan, go, run, db } = useApp();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const existing = data.sessions.find((s) => s.id === draft.sessionId);
  const library = filterRecipes(data.recipes, query, category, '', 'name');
  const count = generateShoppingList(draft.recipes).length;

  const patch = (id: string, change: Partial<PlanningRecipe>) =>
    setDraft((d) => ({ ...d, recipes: d.recipes.map((r) => (r.id === id ? { ...r, ...change } : r)) }));
  const remove = (id: string) => setDraft((d) => ({ ...d, recipes: d.recipes.filter((r) => r.id !== id) }));

  const generate = async () => {
    const now = new Date().toISOString();
    const recipes = draft.recipes.map((r) => relink(r, data.ingredients, true));
    const items = generateShoppingList(recipes, existing?.items, data.settings);
    const session: PlanningSession = {
      id: existing?.id ?? crypto.randomUUID(),
      name: draft.name.trim() || existing?.name || `Shopping ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`,
      recipes,
      items: withCurrentCategories(items, data.ingredients),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    if (await run(() => saveSession(db, session, { used: true }), existing ? 'Shopping list updated' : 'Shopping list saved')) {
      setDraft(EMPTY_DRAFT);
      go({ page: 'list', id: session.id });
    }
  };

  return (
    <>
      <PageHeader title="Meal Planner" subtitle={existing ? `Editing “${existing.name}”` : 'Pick recipes, set portions, get one list.'}>
        {(draft.recipes.length > 0 || draft.sessionId) && <Button variant="ghost" onClick={() => setDraft(EMPTY_DRAFT)}>{existing ? 'Stop editing' : 'Clear all'}</Button>}
      </PageHeader>
      <div className="grid gap-5 lg:grid-cols-[2fr_3fr]">
        <section className="card flex max-h-[70vh] flex-col p-4">
          <h2 className="mb-3 text-xl font-semibold">Recipes</h2>
          <div className="mb-3 flex gap-2">
            <input className="field" aria-label="Search recipes" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
            <select className="field !w-36" aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All</option>
              {data.categories.filter((c) => c.type === 'recipe').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          {data.recipes.length === 0 && <p className="text-muted">No recipes yet. <button type="button" className="text-accent underline" onClick={() => go({ page: 'recipes' })}>Add some first.</button></p>}
          <ul className="min-h-0 overflow-y-auto">
            {library.map((recipe) => {
              const planned = draft.recipes.find((p) => p.recipeId === recipe.id);
              return (
                <li key={recipe.id}>
                  <button type="button" aria-pressed={!!planned} onClick={() => (planned ? remove(planned.id) : addToPlan(recipe))}
                    className={`mb-1 flex w-full items-center gap-3 rounded-xl p-2 text-left transition ${planned ? 'bg-accent-soft' : 'hover:bg-soft'}`}>
                    <RecipeImage recipe={recipe} className="h-10 w-10 shrink-0 rounded-lg" />
                    <span className="min-w-0 flex-1 truncate font-medium">{recipe.name}</span>
                    <span className={`flex h-6 w-6 items-center justify-center rounded-full border ${planned ? 'border-accent bg-accent text-accent-ink' : 'border-line text-muted'}`}>{planned ? '✓' : '+'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="flex flex-col gap-3">
          {draft.recipes.length === 0 ? (
            <Empty title="Nothing planned yet"><p>Click recipes on the left to add them.</p></Empty>
          ) : (
            <>
              <input className="field" aria-label="List name" placeholder={existing?.name ?? 'Name this list, e.g. Weekly shopping'} value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
              <ul className="flex flex-col gap-3">
                {draft.recipes.map((planned) => {
                  const current = data.recipes.find((r) => r.id === planned.recipeId);
                  const fresh = current && snapshotOf(current, data.ingredients);
                  return (
                    <li key={planned.id} className="card rise p-4">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h3 className="text-lg font-semibold">{planned.snapshot.name}</h3>
                        <IconButton icon="close" label={`Remove ${planned.snapshot.name}`} onClick={() => remove(planned.id)} />
                      </div>
                      <Scaler portions={planned.snapshot.portions} multiplier={planned.multiplier} onChange={(multiplier) => patch(planned.id, { multiplier })} />
                      {!current && <p className="mt-2 text-xs text-muted">Deleted from your library. This plan keeps its saved copy.</p>}
                      {fresh && essence(fresh) !== essence(planned.snapshot) && (
                        <p className="mt-2 text-xs text-muted">The recipe has changed since it was planned. <button type="button" className="text-accent underline" onClick={() => patch(planned.id, { snapshot: fresh })}>Use the new version</button></p>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="card sticky bottom-0 flex items-center justify-between gap-3 p-4">
                <span className="text-muted">{draft.recipes.length} recipe{draft.recipes.length === 1 ? '' : 's'} · <strong className="text-ink">{count}</strong> ingredient line{count === 1 ? '' : 's'}</span>
                <Button variant="primary" icon="lists" onClick={generate}>{existing ? 'Update shopping list' : 'Generate shopping list'}</Button>
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
