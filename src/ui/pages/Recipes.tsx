import { useState } from 'react';
import { useApp } from '../store.tsx';
import { Button, Empty, Field, IconButton, Modal, PageHeader } from '../components/kit.tsx';
import { RecipeImage, totalTime } from '../components/RecipeImage.tsx';
import { emptyLine, emptyRecipe } from '../../data/recipes.ts';
import { loadExamples } from '../../data/backup.ts';
import { parseRecipeText } from '../../domain/importText.ts';
import { formatNumber } from '../../domain/format.ts';
import { normalizeName } from '../../domain/normalize.ts';
import type { Recipe } from '../../domain/types.ts';

type Sort = 'name' | 'recent' | 'time';

export function filterRecipes(recipes: Recipe[], query: string, category: string, tag: string, sort: Sort): Recipe[] {
  const q = normalizeName(query);
  return recipes
    .filter((r) => !category || r.categoryId === category)
    .filter((r) => !tag || r.tags.includes(tag))
    .filter((r) => !q || [r.name, r.description, ...r.tags, ...r.ingredients.map((i) => i.displayName)].some((s) => normalizeName(s).includes(q)))
    .sort((a, b) => {
      if (sort === 'recent') return b.createdAt.localeCompare(a.createdAt);
      if (sort === 'time') return (totalTime(a) ?? Infinity) - (totalTime(b) ?? Infinity) || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });
}

function PasteImport({ onClose }: { onClose: () => void }) {
  const { go } = useApp();
  const [text, setText] = useState('');
  const open = () => {
    const parsed = parseRecipeText(text);
    const recipe: Recipe = {
      ...emptyRecipe(),
      name: parsed.name,
      defaultPortions: parsed.portions || 2,
      instructions: parsed.instructions.length ? parsed.instructions : [''],
      ingredients: parsed.ingredients.length ? parsed.ingredients.map((i) => ({ ...emptyLine(), ...i })) : [emptyLine()],
    };
    onClose();
    go({ page: 'edit', initial: recipe });
  };
  return (
    <Modal title="Import from pasted text" onClose={onClose} wide>
      <p className="mb-3 text-muted">Put the title on the first line, then “Ingredients” and “Method” headings. You can check everything before saving.</p>
      <textarea autoFocus aria-label="Recipe text" className="field h-64 font-mono text-sm" value={text} onChange={(e) => setText(e.target.value)}
        placeholder={'Pancakes\nServes 4\nIngredients\n250 g flour\n2 eggs\nMethod\nMix and fry.'} />
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!text.trim()} onClick={open}>Review recipe</Button>
      </div>
    </Modal>
  );
}

export function Recipes() {
  const { data, go, run, db, setSetting, addToPlan, draft } = useApp();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [tag, setTag] = useState('');
  const [sort, setSort] = useState<Sort>('name');
  const [pasting, setPasting] = useState(false);
  const view = data.settings.recipeView;
  const tags = [...new Set(data.recipes.flatMap((r) => r.tags))].sort();
  const shown = filterRecipes(data.recipes, query, category, tag, sort);
  const categoryName = (r: Recipe) => data.categories.find((c) => c.id === r.categoryId)?.name;

  const meta = (r: Recipe) => [categoryName(r), totalTime(r) !== null && `${totalTime(r)} min`, `${formatNumber(r.defaultPortions)} portions`].filter(Boolean).join(' · ');
  const planButton = (r: Recipe) => {
    const planned = draft.recipes.some((p) => p.recipeId === r.id);
    return <IconButton icon={planned ? 'check' : 'plus'} label={planned ? `${r.name} is in the planner` : `Add ${r.name} to the planner`} onClick={(e) => { e.stopPropagation(); if (!planned) addToPlan(r); }} />;
  };

  return (
    <>
      <PageHeader title="Recipes" subtitle={`${shown.length} of ${data.recipes.length}`}>
        <Button icon="upload" onClick={() => setPasting(true)}>Paste text</Button>
        <Button variant="primary" icon="plus" onClick={() => go({ page: 'edit' })}>Add recipe</Button>
      </PageHeader>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Field label="Search" className="min-w-52 flex-1"><input className="field" placeholder="Name, tag or ingredient" value={query} onChange={(e) => setQuery(e.target.value)} /></Field>
        <Field label="Category">
          <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All</option>
            {data.categories.filter((c) => c.type === 'recipe').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Tag">
          <select className="field" value={tag} onChange={(e) => setTag(e.target.value)}>
            <option value="">All</option>
            {tags.map((t) => <option key={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="Sort">
          <select className="field" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="name">A to Z</option>
            <option value="recent">Recently added</option>
            <option value="time">Total time</option>
          </select>
        </Field>
        <div className="flex gap-1" role="group" aria-label="View">
          {(['grid', 'list'] as const).map((v) => (
            <Button key={v} variant={view === v ? 'primary' : 'secondary'} aria-pressed={view === v} onClick={() => setSetting({ recipeView: v })}>{v === 'grid' ? 'Grid' : 'List'}</Button>
          ))}
        </div>
      </div>

      {data.recipes.length === 0 ? (
        <Empty title="Your recipe book is empty">
          <p>Add your first recipe, or load three examples to try things out.</p>
          <div className="flex gap-2">
            <Button variant="primary" icon="plus" onClick={() => go({ page: 'edit' })}>Add recipe</Button>
            <Button onClick={() => run(() => loadExamples(db), 'Example recipes added')}>Load examples</Button>
          </div>
        </Empty>
      ) : shown.length === 0 ? (
        <Empty title="Nothing matches"><p>Try a different search or filter.</p></Empty>
      ) : view === 'grid' ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">
          {shown.map((r) => (
            <li key={r.id} className="card relative overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
              <button type="button" className="block w-full text-left" onClick={() => go({ page: 'recipe', id: r.id })}>
                <RecipeImage recipe={r} className="h-36 w-full" />
                <div className="p-4">
                  <h2 className="truncate pr-8 text-lg font-semibold">{r.name}</h2>
                  <p className="mt-0.5 text-xs text-muted">{meta(r)}</p>
                  <p className="mt-2 line-clamp-2 min-h-10 text-muted">{r.description}</p>
                </div>
              </button>
              <div className="absolute right-2 top-2 rounded-lg bg-surface/90">{planButton(r)}</div>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="card divide-y divide-line">
          {shown.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-3 py-2 hover:bg-soft">
              <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => go({ page: 'recipe', id: r.id })}>
                <RecipeImage recipe={r} className="h-12 w-12 shrink-0 rounded-lg" />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{r.name}</span>
                  <span className="block truncate text-xs text-muted">{meta(r)}</span>
                </span>
              </button>
              {planButton(r)}
            </li>
          ))}
        </ul>
      )}
      {pasting && <PasteImport onClose={() => setPasting(false)} />}
    </>
  );
}
