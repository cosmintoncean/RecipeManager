import { useState } from 'react';
import { useApp } from '../store.tsx';
import { Button, Empty, Field, IconButton, Modal } from '../components/kit.tsx';
import { deleteSession, relink } from '../../data/sessions.ts';
import { insertIngredient, newIngredient, saveIngredient, setIngredientCategory } from '../../data/ingredients.ts';
import { generateShoppingList } from '../../domain/shopping.ts';
import { groupByCategory, toCsv, toText, visibleItems } from '../../domain/exportList.ts';
import { resolveIngredient, suggestDuplicates } from '../../domain/matching.ts';
import { formatQuantity, parseQuantity, round } from '../../domain/format.ts';
import { UNITS, canonicalUnit, toBase, unitFamily } from '../../domain/units.ts';
import { guessCategory } from '../../domain/categoryGuess.ts';
import type { Ingredient, PlanningSession, ShoppingItem } from '../../domain/types.ts';
import { safeFileName, saveTextFile } from '../platform.ts';

/** Store categories are not part of the calculation, so the latest choice always applies. */
export function withCurrentCategories(items: ShoppingItem[], dictionary: Ingredient[]): ShoppingItem[] {
  return items.map((item) => {
    const known = dictionary.find((i) => i.id === item.ingredientId);
    return known ? { ...item, categoryId: known.categoryId } : item;
  });
}

function ItemForm({ session, item, onClose }: { session: PlanningSession; item: ShoppingItem | null; onClose: () => void }) {
  const { data, updateSession, run, db, notify } = useApp();
  const [name, setName] = useState(item?.name ?? '');
  const [amount, setAmount] = useState(item?.quantity == null ? '' : String(round(item.quantity, 3)));
  const [unit, setUnit] = useState(item?.unit ?? '');
  const [category, setCategory] = useState(item?.categoryId ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');
  const manual = !item || item.manual;

  const submit = async () => {
    const quantity = amount.trim() ? parseQuantity(amount) : null;
    if (!name.trim()) return notify('Give the item a name.', true);
    if (amount.trim() && !(quantity! > 0)) return notify('The quantity must be a number above zero.', true);

    let known = data.ingredients.find((i) => i.id === item?.ingredientId) ?? resolveIngredient(name, data.ingredients);
    const chosen = category || known?.categoryId || `ingredient:${guessCategory(name)}`;
    // A category picked by hand is remembered on the ingredient for future lists.
    if (category && category !== item?.categoryId) {
      if (known) await run(() => setIngredientCategory(db, known!.id, category));
      else {
        const created = { ...newIngredient(name), categoryId: category };
        await run(() => db.batch([insertIngredient(created)]));
        known = created;
      }
    }
    const saved: ShoppingItem = {
      ...(item ?? {
        id: crypto.randomUUID(), key: `manual:${crypto.randomUUID()}`, purchased: false, manual: true, removed: false,
        sourceRecipes: [], generatedQuantity: null, generatedUnit: '',
      }),
      ingredientId: known?.id ?? null,
      name: name.trim(),
      quantity,
      unit: canonicalUnit(unit),
      categoryId: chosen,
      notes: notes.trim(),
    };
    updateSession(session.id, (s) => ({
      ...s,
      items: (item ? s.items.map((i) => (i.id === item.id ? saved : i)) : [...s.items, saved]).map((i) =>
        saved.ingredientId && i.ingredientId === saved.ingredientId ? { ...i, categoryId: chosen } : i),
    }));
    onClose();
  };

  return (
    <Modal title={item ? `Edit ${item.name}` : 'Add item'} onClose={onClose}>
      <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Name" className="col-span-2">
          <input className="field" autoFocus={!item} disabled={!manual} list="item-names" value={name} onChange={(e) => setName(e.target.value)} />
          <datalist id="item-names">{data.ingredients.map((i) => <option key={i.id} value={i.canonicalName} />)}</datalist>
        </Field>
        <Field label="Quantity"><input className="field" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Unit">
          <input className="field" list="list-units" value={unit} onChange={(e) => setUnit(e.target.value)} />
          <datalist id="list-units">{UNITS.map((u) => <option key={u.id} value={u.id} />)}</datalist>
        </Field>
        <Field label="Category" className="col-span-2">
          <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Automatic</option>
            {data.categories.filter((c) => c.type === 'ingredient').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Note" className="col-span-2"><input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="col-span-2 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <button type="submit" className="rounded-xl bg-accent px-4 py-1.5 font-medium text-accent-ink">Save</button>
        </div>
      </form>
    </Modal>
  );
}

/** For an ingredient listed both by weight and by volume: record how much a spoonful weighs. */
function CombineForm({ session, ingredient, onClose }: { session: PlanningSession; ingredient: Ingredient; onClose: () => void }) {
  const { data, run, db, updateSession } = useApp();
  const [unit, setUnit] = useState('tbsp');
  const [grams, setGrams] = useState('');
  const weight = parseQuantity(grams);

  const submit = async () => {
    if (!(weight! > 0)) return;
    const updated = { ...ingredient, densityGPerMl: round(weight! / toBase(1, unit), 4) };
    if (!(await run(() => saveIngredient(db, updated), 'Conversion saved'))) return;
    const dictionary = data.ingredients.map((i) => (i.id === ingredient.id ? updated : i));
    updateSession(session.id, (s) => {
      const recipes = s.recipes.map((r) => ({
        ...r,
        snapshot: { ...r.snapshot, lines: r.snapshot.lines.map((l) => (l.ingredientId === ingredient.id ? { ...l, densityGPerMl: updated.densityGPerMl } : l)) },
      }));
      return { ...s, recipes, items: withCurrentCategories(generateShoppingList(recipes, s.items, data.settings), dictionary) };
    });
    onClose();
  };

  return (
    <Modal title={`Combine ${ingredient.canonicalName}`} onClose={onClose}>
      <p className="mb-3 text-muted">Weight and volume can only be added together if you say how much this ingredient weighs. It is saved for next time.</p>
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <span>1</span>
        <select className="field !w-24" aria-label="Volume unit" value={unit} onChange={(e) => setUnit(e.target.value)}>
          <option>tsp</option><option>tbsp</option><option>cup</option><option>ml</option>
        </select>
        <span>weighs</span>
        <input className="field !w-24" aria-label="Weight in grams" autoFocus value={grams} onChange={(e) => setGrams(e.target.value)} />
        <span>g</span>
        <button type="submit" disabled={!(weight! > 0)} className="ml-auto rounded-xl bg-accent px-4 py-1.5 font-medium text-accent-ink disabled:opacity-40">Combine</button>
      </form>
    </Modal>
  );
}

export function ShoppingList({ id }: { id: string }) {
  const { data, go, run, db, confirm, notify, updateSession, setDraft, setSetting } = useApp();
  const [editing, setEditing] = useState<ShoppingItem | 'new' | null>(null);
  const [combining, setCombining] = useState<Ingredient | null>(null);
  const session = data.sessions.find((s) => s.id === id);
  if (!session) return <Empty title="List not found"><Button onClick={() => go({ page: 'lists' })}>Back to lists</Button></Empty>;

  const grouped = data.settings.groupShoppingList;
  const removed = session.items.filter((i) => i.removed).length;
  const items = visibleItems(session.items);
  const open = items.filter((i) => !i.purchased);
  const bought = items.filter((i) => i.purchased);
  const sections = grouped ? groupByCategory(open, data.categories) : [{ name: '', items: open }];

  const change = (itemId: string, patch: Partial<ShoppingItem>) =>
    updateSession(id, (s) => ({ ...s, items: s.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) }));
  const remove = (item: ShoppingItem) =>
    item.manual ? updateSession(id, (s) => ({ ...s, items: s.items.filter((i) => i.id !== item.id) })) : change(item.id, { removed: true });
  const clearPurchased = () =>
    updateSession(id, (s) => ({ ...s, items: s.items.filter((i) => !(i.manual && i.purchased)).map((i) => (i.purchased ? { ...i, removed: true } : i)) }));

  const families = (ingredientId: string) =>
    new Set(items.filter((i) => i.ingredientId === ingredientId && i.quantity !== null).map((i) => unitFamily(i.unit)));
  const combinable = data.ingredients.filter((i) => families(i.id).has('weight') && families(i.id).has('volume'));
  const onList = new Set(items.map((i) => i.ingredientId));
  const lookalikes = suggestDuplicates(data.ingredients, data.distinct).filter(([a, b]) => onList.has(a.id) && onList.has(b.id));

  const editRecipes = () => {
    setDraft({ sessionId: id, name: session.name, recipes: session.recipes });
    go({ page: 'planner' });
  };
  const applyDictionary = () => {
    updateSession(id, (s) => {
      const recipes = s.recipes.map((r) => relink(r, data.ingredients, false));
      return { ...s, recipes, items: withCurrentCategories(generateShoppingList(recipes, s.items, data.settings), data.ingredients) };
    });
    notify('List recalculated with your ingredient settings');
  };
  const exportAs = (extension: 'txt' | 'csv') => {
    const contents = extension === 'txt' ? toText(session.name, session.items, data.categories, grouped) : `\uFEFF${toCsv(session.items, data.categories)}`;
    saveTextFile(`${safeFileName(session.name)}.${extension}`, extension, contents)
      .then((saved) => saved && notify('List exported'))
      .catch((e) => notify(String(e), true));
  };
  const copy = () =>
    navigator.clipboard.writeText(toText(session.name, session.items, data.categories, grouped))
      .then(() => notify('Copied to the clipboard'), () => notify('The clipboard is not available.', true));

  const row = (item: ShoppingItem) => (
    <li key={item.id} className="group flex items-center gap-3 px-4 py-2.5 transition hover:bg-soft">
      <input type="checkbox" className="h-5 w-5 shrink-0 accent-[var(--accent)]" checked={item.purchased} aria-label={`Bought ${item.name}`} onChange={(e) => change(item.id, { purchased: e.target.checked })} />
      <div className="min-w-0 flex-1">
        <span className={`font-medium ${item.purchased ? 'text-muted line-through' : ''}`}>{item.name}</span>
        <span className="block truncate text-xs text-muted">
          {[item.notes, item.manual ? 'Added by you' : item.sourceRecipes.join(', ')].filter(Boolean).join(' · ')}
        </span>
      </div>
      <span className={`shrink-0 text-base font-semibold tabular-nums ${item.purchased ? 'text-muted' : ''}`}>{formatQuantity(item.quantity, item.unit)}</span>
      <span className="flex opacity-40 group-focus-within:opacity-100 group-hover:opacity-100">
        <IconButton icon="edit" label={`Edit ${item.name}`} onClick={() => setEditing(item)} />
        <IconButton icon="trash" label={`Remove ${item.name}`} onClick={() => remove(item)} />
      </span>
    </li>
  );

  return (
    <>
      <div className="no-print mb-3"><Button variant="ghost" icon="back" onClick={() => go({ page: 'lists' })}>Shopping Lists</Button></div>
      <header className="no-print mb-4">
        <input className="w-full bg-transparent font-display text-3xl font-semibold outline-none focus:border-b focus:border-accent" aria-label="List name" value={session.name}
          onChange={(e) => updateSession(id, (s) => ({ ...s, name: e.target.value }))} />
        <p className="mt-1 text-muted">
          <strong className="text-ink">{items.length}</strong> items · {bought.length} bought · {open.length} to go
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {session.recipes.map((r) => <span key={r.id} className="chip">{r.snapshot.name} · {round(r.snapshot.portions * r.multiplier, 2)} portions</span>)}
        </div>
      </header>

      <div className="no-print mb-4 flex flex-wrap gap-2">
        <Button variant="primary" icon="plus" onClick={() => setEditing('new')}>Add item</Button>
        <Button icon="planner" onClick={editRecipes}>Edit recipes</Button>
        <Button aria-pressed={grouped} onClick={() => setSetting({ groupShoppingList: !grouped })}>{grouped ? 'Sort A to Z' : 'Group by category'}</Button>
        <Button icon="copy" onClick={copy}>Copy</Button>
        <Button icon="download" onClick={() => exportAs('txt')}>TXT</Button>
        <Button icon="download" onClick={() => exportAs('csv')}>CSV</Button>
        <Button icon="print" onClick={() => window.print()}>Print / PDF</Button>
        <Button variant="ghost" title="Use current aliases, merges and conversions" onClick={applyDictionary}>Recalculate</Button>
        <Button variant="danger" icon="trash" onClick={async () => {
          if (!(await confirm(`Delete “${session.name}”?`, 'The list and its shopping progress cannot be recovered.'))) return;
          go({ page: 'lists' });
          run(() => deleteSession(db, id), 'List deleted');
        }}>Delete</Button>
      </div>

      {combinable.map((ingredient) => (
        <p key={ingredient.id} className="card no-print mb-3 flex items-center justify-between gap-3 px-4 py-2">
          <span>{ingredient.canonicalName} is listed by weight and by volume.</span>
          <Button onClick={() => setCombining(ingredient)}>Combine…</Button>
        </p>
      ))}
      {lookalikes.length > 0 && (
        <p className="card no-print mb-3 flex items-center justify-between gap-3 px-4 py-2">
          <span>These may be the same: {lookalikes.map(([a, b]) => `${a.canonicalName} / ${b.canonicalName}`).join(', ')}.</span>
          <Button onClick={() => go({ page: 'ingredients' })}>Review</Button>
        </p>
      )}

      <div className="no-print flex flex-col gap-4">
        {items.length === 0 && <Empty title="This list is empty"><p>Add an item or edit the recipes.</p></Empty>}
        {sections.filter((s) => s.items.length).map((section) => (
          <section key={section.name} className="card overflow-hidden">
            {section.name && <h2 className="bg-soft px-4 py-1.5 text-base font-semibold">{section.name}</h2>}
            <ul className="divide-y divide-line">{section.items.map(row)}</ul>
          </section>
        ))}
        {bought.length > 0 && (
          <section className="card overflow-hidden opacity-90">
            <div className="flex items-center justify-between bg-soft px-4 py-1.5">
              <h2 className="text-base font-semibold">Purchased ({bought.length})</h2>
              <Button variant="ghost" onClick={clearPurchased}>Clear purchased</Button>
            </div>
            <ul className="divide-y divide-line">{bought.map(row)}</ul>
          </section>
        )}
      </div>

      {removed > 0 && (
        <div className="no-print mt-3">
          <Button variant="ghost" onClick={() => updateSession(id, (s) => ({ ...s, items: s.items.map((i) => ({ ...i, removed: false })) }))}>
            Bring back removed items ({removed})
          </Button>
        </div>
      )}

      <div className="print-only">
        <h1 className="mb-3 text-2xl font-semibold">{session.name}</h1>
        {(grouped ? groupByCategory(items, data.categories) : [{ name: '', items }]).map((section) => (
          <section key={section.name} className="mb-3">
            {section.name && <h2 className="border-b border-line font-semibold">{section.name}</h2>}
            <ul>
              {section.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-4 py-0.5">
                  <span>{i.purchased ? '☑' : '☐'} {i.name}{i.notes && ` (${i.notes})`}</span>
                  <span>{formatQuantity(i.quantity, i.unit)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {editing && <ItemForm session={session} item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {combining && <CombineForm session={session} ingredient={combining} onClose={() => setCombining(null)} />}
    </>
  );
}
