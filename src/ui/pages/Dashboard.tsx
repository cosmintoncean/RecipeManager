import { useApp } from '../store.tsx';
import { Button, PageHeader } from '../components/kit.tsx';
import { RecipeImage } from '../components/RecipeImage.tsx';
import { SessionRow } from './Lists.tsx';
import { KitchenQuote } from '../components/KitchenQuote.tsx';
import type { Recipe } from '../../domain/types.ts';

function Strip({ title, recipes, empty }: { title: string; recipes: Recipe[]; empty: string }) {
  const { go } = useApp();
  return (
    <section className="card p-4">
      <h2 className="mb-2 text-xl font-semibold">{title}</h2>
      {recipes.length === 0 && <p className="text-muted">{empty}</p>}
      <ul>
        {recipes.map((r) => (
          <li key={r.id}>
            <button type="button" className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-soft" onClick={() => go({ page: 'recipe', id: r.id })}>
              <RecipeImage recipe={r} className="h-10 w-10 shrink-0 rounded-lg" />
              <span className="truncate font-medium">{r.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Dashboard() {
  const { data, go } = useApp();
  const added = [...data.recipes].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  const used = data.recipes.filter((r) => r.lastUsedAt).sort((a, b) => b.lastUsedAt!.localeCompare(a.lastUsedAt!)).slice(0, 5);
  return (
    <>
      <PageHeader title="What are we cooking?" subtitle={`${data.recipes.length} saved recipe${data.recipes.length === 1 ? '' : 's'} · ${data.sessions.length} shopping list${data.sessions.length === 1 ? '' : 's'}`} />
      <div className="mb-5 flex flex-wrap gap-2">
        <Button variant="primary" icon="plus" onClick={() => go({ page: 'edit' })}>Add recipe</Button>
        <Button icon="lists" onClick={() => go({ page: 'planner' })}>Create shopping list</Button>
        <Button icon="recipes" onClick={() => go({ page: 'recipes' })}>Browse recipes</Button>
      </div>
      <div className="mb-5 grid gap-5 md:grid-cols-2">
        <Strip title="Recently added" recipes={added} empty="Recipes you add appear here." />
        <Strip title="Recently used" recipes={used} empty="Recipes you put on a shopping list appear here." />
      </div>
      <section className="card overflow-hidden">
        <h2 className="px-4 pt-4 text-xl font-semibold">Recent planning sessions</h2>
        {data.sessions.length === 0 ? <p className="p-4 text-muted">None yet.</p> : (
          <ul className="mt-2 divide-y divide-line">{data.sessions.slice(0, 4).map((s) => <SessionRow key={s.id} session={s} />)}</ul>
        )}
      </section>
      <KitchenQuote />
    </>
  );
}
