import { useApp } from '../store.tsx';
import { Button, Empty, IconButton, PageHeader } from '../components/kit.tsx';
import { deleteSession } from '../../data/sessions.ts';
import { visibleItems } from '../../domain/exportList.ts';
import type { PlanningSession } from '../../domain/types.ts';

export function SessionRow({ session, onDelete }: { session: PlanningSession; onDelete?: () => void }) {
  const { go } = useApp();
  const items = visibleItems(session.items);
  const bought = items.filter((i) => i.purchased).length;
  return (
    <li className="flex items-center gap-3 px-4 py-3 hover:bg-soft">
      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => go({ page: 'list', id: session.id })}>
        <span className="block truncate font-semibold">{session.name}</span>
        <span className="block truncate text-xs text-muted">
          {new Date(session.createdAt).toLocaleDateString()} · {session.recipes.map((r) => r.snapshot.name).join(', ') || 'no recipes'}
        </span>
      </button>
      <span className="text-xs text-muted tabular-nums">{bought}/{items.length} bought</span>
      <progress className="h-1.5 w-20 accent-[var(--accent)]" value={bought} max={items.length || 1} />
      {onDelete && <IconButton icon="trash" label={`Delete ${session.name}`} onClick={onDelete} />}
    </li>
  );
}

export function Lists() {
  const { data, run, db, confirm, go, setDraft } = useApp();
  const newList = () => {
    setDraft({ sessionId: null, name: '', recipes: [] });
    go({ page: 'planner' });
  };
  return (
    <>
      <PageHeader title="Shopping Lists" subtitle="Saved planning sessions">
        <Button variant="primary" icon="plus" onClick={newList}>New shopping list</Button>
      </PageHeader>
      {data.sessions.length === 0 ? (
        <Empty title="No saved lists yet"><p>Plan a few recipes and generate your first one.</p></Empty>
      ) : (
        <ul className="card divide-y divide-line">
          {data.sessions.map((s) => (
            <SessionRow key={s.id} session={s} onDelete={async () => {
              if (await confirm(`Delete “${s.name}”?`, 'The list and its shopping progress cannot be recovered.')) run(() => deleteSession(db, s.id), 'List deleted');
            }} />
          ))}
        </ul>
      )}
    </>
  );
}
