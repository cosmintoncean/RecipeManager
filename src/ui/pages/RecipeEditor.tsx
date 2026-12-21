import { useState } from 'react';
import { useApp } from '../store.tsx';
import { Button, Field, IconButton, PageHeader } from '../components/kit.tsx';
import { emptyLine, emptyRecipe, saveRecipe } from '../../data/recipes.ts';
import { resolveIngredient } from '../../domain/matching.ts';
import { UNITS, canonicalUnit, unitFamily } from '../../domain/units.ts';
import { parseQuantity, round } from '../../domain/format.ts';
import type { Difficulty, Recipe, RecipeIngredient } from '../../domain/types.ts';
import { cleanLink } from '../../domain/links.ts';
import { readImage } from '../platform.ts';
import { PhotoIngredients } from '../components/PhotoIngredients.tsx';
import type { ParsedLine } from '../../domain/importText.ts';

type Line = RecipeIngredient & { amount: string };

const toLine = (l: RecipeIngredient): Line => ({ ...l, amount: l.quantity === null ? '' : String(round(l.quantity, 3)) });
const minutes = (v: string) => (v === '' ? null : Math.max(0, Math.round(Number(v))));

function move<T>(list: T[], index: number, delta: number): T[] {
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(index + delta, 0, item);
  return next;
}

export function RecipeEditor({ id, initial }: { id?: string; initial?: Recipe }) {
  const { data, go, run, db, dirty, notify } = useApp();
  const [recipe, setRecipe] = useState<Recipe>(() => data.recipes.find((r) => r.id === id) ?? initial ?? emptyRecipe());
  const [lines, setLines] = useState<Line[]>(() => (recipe.ingredients.length ? recipe.ingredients : [emptyLine()]).map(toLine));
  const [steps, setSteps] = useState(() => (recipe.instructions.length ? recipe.instructions : ['']));
  const [tagText, setTagText] = useState(recipe.tags.join(', '));
  const [portions, setPortions] = useState(String(recipe.defaultPortions));
  const [focusLine, setFocusLine] = useState('');
  const [fromPhoto, setFromPhoto] = useState(false);

  if (initial) dirty.current = true;
  const touch = () => { dirty.current = true; };
  const set = (patch: Partial<Recipe>) => { touch(); setRecipe((r) => ({ ...r, ...patch })); };
  const setLine = (i: number, patch: Partial<Line>) => { touch(); setLines((all) => all.map((l, n) => (n === i ? { ...l, ...patch } : l))); };
  const addLine = () => {
    const line = toLine(emptyLine());
    touch();
    setFocusLine(line.id);
    setLines((all) => [...all, line]);
  };

  const addParsed = (parsed: ParsedLine[]) => {
    touch();
    // Blank rows are dropped so the new ingredients do not start below an empty one.
    setLines((all) => [...all.filter((l) => l.displayName.trim() || l.amount.trim()), ...parsed.map((p) => toLine({ ...emptyLine(), ...p }))]);
  };

  const customUnits = [...new Set(data.recipes.flatMap((r) => r.ingredients.map((l) => l.unit)))]
    .filter((u) => u && !UNITS.some((d) => d.id === u));
  const names = data.ingredients.flatMap((i) => [i.canonicalName, ...i.aliases]);

  const save = async () => {
    const bad = lines.find((l) => l.amount.trim() && parseQuantity(l.amount) === null);
    if (bad) return notify(`“${bad.amount}” is not a quantity. Use a number or a fraction such as 1 1/2.`, true);
    if (recipe.sourceUrl.trim() && !cleanLink(recipe.sourceUrl)) return notify('The source link must be a web address, or left empty.', true);
    const complete: Recipe = {
      ...recipe,
      defaultPortions: parseQuantity(portions) ?? 0,
      tags: tagText.split(','),
      instructions: steps,
      ingredients: lines
        .filter((l) => l.displayName.trim() || l.amount.trim())
        .map(({ amount, ...l }) => ({ ...l, quantity: amount.trim() ? parseQuantity(amount) : null })),
    };
    if (await run(() => saveRecipe(db, complete), 'Recipe saved')) {
      dirty.current = false;
      go({ page: 'recipe', id: recipe.id });
    }
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <PageHeader title={id ? 'Edit recipe' : 'New recipe'}>
        <Button onClick={() => go(id ? { page: 'recipe', id } : { page: 'recipes' })}>Cancel</Button>
        <Button variant="primary" icon="check" onClick={save}>Save recipe</Button>
      </PageHeader>

      <section className="card mb-5 grid gap-4 p-5 sm:grid-cols-4">
        <Field label="Name" className="sm:col-span-4"><input className="field text-lg" autoFocus value={recipe.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Description" className="sm:col-span-4"><textarea className="field" rows={2} value={recipe.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label="Category">
          <select className="field" value={recipe.categoryId ?? ''} onChange={(e) => set({ categoryId: e.target.value || null })}>
            <option value="">None</option>
            {data.categories.filter((c) => c.type === 'recipe').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Portions"><input className="field" inputMode="decimal" value={portions} onChange={(e) => { touch(); setPortions(e.target.value); }} /></Field>
        <Field label="Prep (min)"><input className="field" type="number" min="0" value={recipe.prepTime ?? ''} onChange={(e) => set({ prepTime: minutes(e.target.value) })} /></Field>
        <Field label="Cook (min)"><input className="field" type="number" min="0" value={recipe.cookTime ?? ''} onChange={(e) => set({ cookTime: minutes(e.target.value) })} /></Field>
        <Field label="Difficulty">
          <select className="field" value={recipe.difficulty} onChange={(e) => set({ difficulty: e.target.value as Difficulty })}>
            <option value="">Not set</option><option>Easy</option><option>Medium</option><option>Hard</option>
          </select>
        </Field>
        <Field label="Source link (reel or page)" className="sm:col-span-4"><input className="field" placeholder="https://…" value={recipe.sourceUrl} onChange={(e) => set({ sourceUrl: e.target.value })} /></Field>
        <Field label="Tags (comma separated)" className="sm:col-span-3"><input className="field" value={tagText} onChange={(e) => { touch(); setTagText(e.target.value); }} /></Field>
        <div className="sm:col-span-4">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Cover image</span>
          <div className="flex items-center gap-3">
            {recipe.image && <img src={recipe.image} alt="" className="h-20 w-28 rounded-lg object-cover" />}
            <input type="file" accept="image/*" aria-label="Choose cover image" onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) readImage(file).then((image) => set({ image })).catch(() => notify('That image could not be read.', true));
            }} />
            {recipe.image && <Button variant="ghost" onClick={() => set({ image: null })}>Remove image</Button>}
          </div>
        </div>
      </section>

      <section className="card mb-5 p-5">
        <h2 className="mb-3 text-xl font-semibold">Ingredients</h2>
        <datalist id="ingredient-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
        <datalist id="unit-names">{[...UNITS.map((u) => u.id), ...customUnits].map((u) => <option key={u} value={u} />)}</datalist>
        <div className="mb-1 grid grid-cols-[minmax(0,3fr)_5rem_7rem_minmax(0,2fr)_minmax(0,2fr)_6rem] gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
          <span>Ingredient</span><span>Quantity</span><span>Unit</span><span>Preparation</span><span>Notes</span><span />
        </div>
        {lines.map((line, i) => (
          <div key={line.id} className="mb-2 grid grid-cols-[minmax(0,3fr)_5rem_7rem_minmax(0,2fr)_minmax(0,2fr)_6rem] items-center gap-2"
            onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); addLine(); } }}>
            <input className="field" aria-label={`Ingredient ${i + 1}`} list="ingredient-names" autoFocus={line.id === focusLine} value={line.displayName}
              onChange={(e) => setLine(i, { displayName: e.target.value })}
              onBlur={() => {
                const known = resolveIngredient(line.displayName, data.ingredients);
                if (known?.preferredUnit && !line.unit) setLine(i, { unit: known.preferredUnit });
              }} />
            <input className="field" aria-label={`Quantity ${i + 1}`} disabled={unitFamily(line.unit) === 'taste'} value={unitFamily(line.unit) === 'taste' ? '' : line.amount} onChange={(e) => setLine(i, { amount: e.target.value })} />
            <input className="field" aria-label={`Unit ${i + 1}`} list="unit-names" value={line.unit} onChange={(e) => setLine(i, { unit: e.target.value })}
              onBlur={() => line.unit && setLine(i, { unit: canonicalUnit(line.unit) })} />
            <input className="field" aria-label={`Preparation ${i + 1}`} placeholder="chopped…" value={line.preparation} onChange={(e) => setLine(i, { preparation: e.target.value })} />
            <input className="field" aria-label={`Notes ${i + 1}`} value={line.notes} onChange={(e) => setLine(i, { notes: e.target.value })} />
            <div className="flex justify-end">
              <IconButton icon="up" label="Move up" disabled={i === 0} onClick={() => { touch(); setLines(move(lines, i, -1)); }} />
              <IconButton icon="down" label="Move down" disabled={i === lines.length - 1} onClick={() => { touch(); setLines(move(lines, i, 1)); }} />
              <IconButton icon="trash" label="Remove ingredient" onClick={() => { touch(); setLines(lines.filter((_, n) => n !== i)); }} />
            </div>
          </div>
        ))}
        <Button icon="plus" onClick={addLine}>Add ingredient</Button>
        <Button icon="upload" className="ml-2" onClick={() => setFromPhoto(true)}>Read from photo</Button>
        <span className="ml-3 text-xs text-muted">Press Enter in a row to start the next one.</span>
      </section>

      <section className="card mb-5 p-5">
        <h2 className="mb-3 text-xl font-semibold">Instructions</h2>
        {steps.map((step, i) => (
          <div key={i} className="mb-2 flex items-start gap-2">
            <span className="mt-1.5 w-6 shrink-0 text-center font-semibold text-muted">{i + 1}</span>
            <textarea className="field" rows={2} aria-label={`Step ${i + 1}`} value={step} onChange={(e) => { touch(); setSteps(steps.map((s, n) => (n === i ? e.target.value : s))); }} />
            <IconButton icon="up" label="Move step up" disabled={i === 0} onClick={() => { touch(); setSteps(move(steps, i, -1)); }} />
            <IconButton icon="down" label="Move step down" disabled={i === steps.length - 1} onClick={() => { touch(); setSteps(move(steps, i, 1)); }} />
            <IconButton icon="trash" label="Remove step" onClick={() => { touch(); setSteps(steps.filter((_, n) => n !== i)); }} />
          </div>
        ))}
        <Button icon="plus" onClick={() => { touch(); setSteps([...steps, '']); }}>Add step</Button>
      </section>

      <section className="card mb-5 p-5">
        <Field label="Personal notes"><textarea className="field" rows={3} value={recipe.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
      </section>
      <div className="flex justify-end"><Button variant="primary" icon="check" onClick={save}>Save recipe</Button></div>
      {fromPhoto && <PhotoIngredients onAdd={addParsed} onClose={() => setFromPhoto(false)} />}
    </form>
  );
}
