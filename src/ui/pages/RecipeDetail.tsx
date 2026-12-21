import { useState } from 'react';
import { useApp } from '../store.tsx';
import { Button, Empty, PageHeader } from '../components/kit.tsx';
import { Scaler } from '../components/Scaler.tsx';
import { RecipeImage } from '../components/RecipeImage.tsx';
import { deleteRecipe, duplicateOf, saveRecipe } from '../../data/recipes.ts';
import { exportRecipes } from '../../data/backup.ts';
import { scaleLines } from '../../domain/scaling.ts';
import { formatNumber, formatQuantity } from '../../domain/format.ts';
import { openLink, safeFileName, saveTextFile } from '../platform.ts';

export function RecipeDetail({ id }: { id: string }) {
  const { data, go, run, db, confirm, addToPlan, draft, notify } = useApp();
  const recipe = data.recipes.find((r) => r.id === id);
  const planned = draft.recipes.find((p) => p.recipeId === id);
  const [multiplier, setMultiplier] = useState(planned?.multiplier ?? 1);
  if (!recipe) return <Empty title="Recipe not found"><Button onClick={() => go({ page: 'recipes' })}>Back to recipes</Button></Empty>;
  const category = data.categories.find((c) => c.id === recipe.categoryId)?.name;

  const duplicate = async () => {
    const copy = duplicateOf(recipe);
    if (await run(() => saveRecipe(db, copy), 'Recipe duplicated')) go({ page: 'recipe', id: copy.id });
  };
  const remove = async () => {
    if (!(await confirm(`Delete ${recipe.name}?`, 'Saved shopping lists keep their own copy. The recipe itself cannot be recovered.'))) return;
    if (await run(() => deleteRecipe(db, recipe.id), 'Recipe deleted')) go({ page: 'recipes' });
  };

  return (
    <>
      <div className="no-print mb-3"><Button variant="ghost" icon="back" onClick={() => go({ page: 'recipes' })}>Recipes</Button></div>
      <div className="print-only"><h1 className="text-2xl font-semibold">{recipe.name}</h1></div>
      <PageHeader title={recipe.name} subtitle={recipe.description}>
        <Button icon="edit" onClick={() => go({ page: 'edit', id })}>Edit</Button>
        <Button icon="copy" onClick={duplicate}>Duplicate</Button>
        <Button icon="print" onClick={() => window.print()}>Print</Button>
        <Button icon="download" onClick={() => exportRecipes(db, [id]).then((json) => saveTextFile(`${safeFileName(recipe.name)}.json`, 'json', json)).catch((e) => notify(String(e), true))}>Export</Button>
        <Button variant="danger" icon="trash" onClick={remove}>Delete</Button>
      </PageHeader>

      {recipe.image && <RecipeImage recipe={recipe} className="no-print mb-5 h-64 w-full rounded-2xl" />}

      <div className="mb-5 flex flex-wrap gap-2">
        {category && <span className="chip">{category}</span>}
        {recipe.prepTime !== null && <span className="chip">Prep {recipe.prepTime} min</span>}
        {recipe.cookTime !== null && <span className="chip">Cook {recipe.cookTime} min</span>}
        {recipe.difficulty && <span className="chip">{recipe.difficulty}</span>}
        {recipe.tags.map((t) => <span key={t} className="chip">#{t}</span>)}
      </div>

      {recipe.sourceUrl && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <Button className="no-print" onClick={() => openLink(recipe.sourceUrl).catch((e) => notify(String(e), true))}>Open source</Button>
          <span className="min-w-0 select-all break-all text-xs text-muted">{recipe.sourceUrl}</span>
        </div>
      )}

      <div className="card no-print mb-5 flex flex-wrap items-center justify-between gap-4 p-4">
        <Scaler portions={recipe.defaultPortions} multiplier={multiplier} onChange={setMultiplier} />
        <Button variant="primary" icon="planner" onClick={() => { addToPlan(recipe, multiplier); notify(planned ? 'Planner portions updated' : 'Added to the Meal Planner'); }}>
          {planned ? 'Update in Meal Planner' : 'Add to Meal Planner'}
        </Button>
      </div>

      <div className="grid gap-5 md:grid-cols-[2fr_3fr] print:block">
        <section className="card self-start p-5">
          <h2 className="mb-1 text-xl font-semibold">Ingredients</h2>
          <p className="mb-3 text-xs text-muted">For {formatNumber(recipe.defaultPortions * multiplier)} portions</p>
          <ul className="divide-y divide-line">
            {scaleLines(recipe.ingredients, multiplier).map((line) => (
              <li key={line.id} className="flex justify-between gap-3 py-2">
                <span>
                  {line.displayName}
                  {line.preparation && <span className="text-muted">, {line.preparation}</span>}
                  {line.notes && <span className="block text-xs text-muted">{line.notes}</span>}
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{formatQuantity(line.quantity, line.unit)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="card self-start p-5">
          <h2 className="mb-3 text-xl font-semibold">Instructions</h2>
          {recipe.instructions.length === 0 && <p className="text-muted">No steps written yet.</p>}
          <ol className="space-y-4">
            {recipe.instructions.map((step, i) => (
              <li key={i} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-bold">{i + 1}</span>
                <p className="whitespace-pre-wrap leading-relaxed">{step}</p>
              </li>
            ))}
          </ol>
          {recipe.notes && (
            <div className="mt-6 rounded-xl bg-soft p-4">
              <h3 className="mb-1 font-semibold">Notes</h3>
              <p className="whitespace-pre-wrap">{recipe.notes}</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
