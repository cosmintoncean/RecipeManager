import { useState } from 'react';
import { useApp } from '../store.tsx';
import { Button, Empty, Field, IconButton, Modal, PageHeader } from '../components/kit.tsx';
import { deleteIngredient, markDifferent, mergeIngredients, newIngredient, saveIngredient } from '../../data/ingredients.ts';
import { suggestDuplicates } from '../../domain/matching.ts';
import { normalizeName } from '../../domain/normalize.ts';
import { UNITS } from '../../domain/units.ts';
import { parseQuantity } from '../../domain/format.ts';
import type { Ingredient } from '../../domain/types.ts';

function IngredientForm({ ingredient, isNew, onClose }: { ingredient: Ingredient; isNew: boolean; onClose: () => void }) {
  const { data, run, db, confirm } = useApp();
  const [form, setForm] = useState(ingredient);
  const [aliases, setAliases] = useState(ingredient.aliases.join(', '));
  const [density, setDensity] = useState(ingredient.densityGPerMl === null ? '' : String(ingredient.densityGPerMl));
  const [mergeId, setMergeId] = useState('');
  const set = (patch: Partial<Ingredient>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    const value = density.trim() ? parseQuantity(density) : null;
    const saved = { ...form, aliases: aliases.split(','), densityGPerMl: value };
    if (await run(() => saveIngredient(db, saved), 'Ingredient saved')) onClose();
  };
  const merge = async () => {
    const other = data.ingredients.find((i) => i.id === mergeId)!;
    onClose();
    if (await confirm('Merge ingredients?', `“${other.canonicalName}” becomes another name for “${ingredient.canonicalName}”. This cannot be undone.`, 'Merge')) {
      run(() => mergeIngredients(db, ingredient.id, mergeId), 'Ingredients merged');
    }
  };

  return (
    <Modal title={isNew ? 'New ingredient' : ingredient.canonicalName} onClose={onClose} wide>
      <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Name"><input className="field" value={form.canonicalName} onChange={(e) => set({ canonicalName: e.target.value })} /></Field>
        <Field label="Category">
          <select className="field" value={form.categoryId ?? ''} onChange={(e) => set({ categoryId: e.target.value || null })}>
            {data.categories.filter((c) => c.type === 'ingredient').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Other names (comma separated)" className="col-span-2"><input className="field" value={aliases} onChange={(e) => setAliases(e.target.value)} /></Field>
        <Field label="Preferred display unit">
          <select className="field" value={form.preferredUnit ?? ''} onChange={(e) => set({ preferredUnit: e.target.value || null })}>
            <option value="">Automatic</option>
            {UNITS.filter((u) => u.family === 'weight' || u.family === 'volume').map((u) => <option key={u.id}>{u.id}</option>)}
          </select>
        </Field>
        <Field label="Density (grams per ml)">
          <input className="field" placeholder="empty = never convert" value={density} onChange={(e) => setDensity(e.target.value)} />
          <span className="mt-1 block text-xs text-muted">Grams in one tablespoon ÷ 15.</span>
        </Field>
        <Field label="Notes" className="col-span-2"><textarea className="field" rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
        <div className="col-span-2 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <button type="submit" className="rounded-xl bg-accent px-4 py-1.5 font-medium text-accent-ink">Save</button>
        </div>
      </form>
      {!isNew && (
        <div className="mt-5 flex items-end gap-2 border-t border-line pt-4">
          <Field label="Merge another ingredient into this one" className="flex-1">
            <select className="field" value={mergeId} onChange={(e) => setMergeId(e.target.value)}>
              <option value="">Choose…</option>
              {data.ingredients.filter((i) => i.id !== ingredient.id).map((i) => <option key={i.id} value={i.id}>{i.canonicalName}</option>)}
            </select>
          </Field>
          <Button disabled={!mergeId} onClick={merge}>Merge</Button>
        </div>
      )}
    </Modal>
  );
}

export function Ingredients() {
  const { data, run, db, confirm } = useApp();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState<{ ingredient: Ingredient; isNew: boolean } | null>(null);
  const q = normalizeName(query);
  const shown = data.ingredients.filter((i) => (!category || i.categoryId === category) && (!q || [i.canonicalName, ...i.aliases].some((n) => normalizeName(n).includes(q))));
  const suggestions = suggestDuplicates(data.ingredients, data.distinct);
  const uses = (id: string) => data.recipes.filter((r) => r.ingredients.some((l) => l.ingredientId === id)).length;

  return (
    <>
      <PageHeader title="Ingredients" subtitle="Names, aliases and conversions used to build shopping lists">
        <Button variant="primary" icon="plus" onClick={() => setEditing({ ingredient: newIngredient(''), isNew: true })}>Add ingredient</Button>
      </PageHeader>

      {suggestions.length > 0 && (
        <section className="card mb-5 p-4">
          <h2 className="mb-2 text-xl font-semibold">Possibly the same</h2>
          <ul className="divide-y divide-line">
            {suggestions.map(([a, b]) => (
              <li key={`${a.id}${b.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><strong>{a.canonicalName}</strong> and <strong>{b.canonicalName}</strong></span>
                <span className="flex gap-2">
                  {[[a, b], [b, a]].map(([keep, drop]) => (
                    <Button key={keep.id} onClick={async () => {
                      if (await confirm('Merge ingredients?', `“${drop.canonicalName}” becomes another name for “${keep.canonicalName}”. This cannot be undone.`, 'Merge')) run(() => mergeIngredients(db, keep.id, drop.id), 'Ingredients merged');
                    }}>Keep “{keep.canonicalName}”</Button>
                  ))}
                  <Button variant="ghost" onClick={() => run(() => markDifferent(db, a.id, b.id))}>They are different</Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mb-4 flex gap-3">
        <input className="field" aria-label="Search ingredients" placeholder="Search names and aliases" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="field !w-52" aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {data.categories.filter((c) => c.type === 'ingredient').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      {shown.length === 0 ? (
        <Empty title={data.ingredients.length ? 'Nothing matches' : 'No ingredients yet'}><p>Ingredients are added automatically when you save recipes.</p></Empty>
      ) : (
        <ul className="card divide-y divide-line">
          {shown.map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-4 py-2 hover:bg-soft">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing({ ingredient: i, isNew: false })}>
                <span className="font-medium">{i.canonicalName}</span>
                <span className="block truncate text-xs text-muted">
                  {[data.categories.find((c) => c.id === i.categoryId)?.name, i.aliases.length && `also: ${i.aliases.join(', ')}`, i.densityGPerMl && `${i.densityGPerMl} g/ml`].filter(Boolean).join(' · ')}
                </span>
              </button>
              <span className="text-xs text-muted">{uses(i.id)} recipe{uses(i.id) === 1 ? '' : 's'}</span>
              <IconButton icon="trash" label={`Delete ${i.canonicalName}`} disabled={uses(i.id) > 0} onClick={async () => {
                if (await confirm(`Delete ${i.canonicalName}?`, 'Its aliases and conversion are deleted too.')) run(() => deleteIngredient(db, i.id), 'Ingredient deleted');
              }} />
            </li>
          ))}
        </ul>
      )}
      {editing && <IngredientForm {...editing} onClose={() => setEditing(null)} />}
    </>
  );
}
