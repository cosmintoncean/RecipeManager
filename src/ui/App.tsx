import { AppProvider, useApp, type Route } from './store.tsx';
import { useState } from 'react';
import { Button, Icon } from './components/kit.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import { Recipes } from './pages/Recipes.tsx';
import { RecipeDetail } from './pages/RecipeDetail.tsx';
import { RecipeEditor } from './pages/RecipeEditor.tsx';
import { Planner } from './pages/Planner.tsx';
import { Lists } from './pages/Lists.tsx';
import { ShoppingList } from './pages/ShoppingList.tsx';
import { Ingredients } from './pages/Ingredients.tsx';
import { Settings } from './pages/Settings.tsx';

const NAV = [
  ['dashboard', 'Dashboard'], ['recipes', 'Recipes'], ['planner', 'Meal Planner'],
  ['lists', 'Shopping Lists'], ['ingredients', 'Ingredients'], ['settings', 'Settings'],
] as const;

const SECTION: Record<Route['page'], string> = {
  dashboard: 'dashboard', recipes: 'recipes', recipe: 'recipes', edit: 'recipes', planner: 'planner',
  lists: 'lists', list: 'lists', ingredients: 'ingredients', settings: 'settings',
};

function Page() {
  const { route } = useApp();
  switch (route.page) {
    case 'dashboard': return <Dashboard />;
    case 'recipes': return <Recipes />;
    case 'recipe': return <RecipeDetail key={route.id} id={route.id} />;
    case 'edit': return <RecipeEditor key={route.id ?? route.initial?.id ?? 'new'} id={route.id} initial={route.initial} />;
    case 'planner': return <Planner />;
    case 'lists': return <Lists />;
    case 'list': return <ShoppingList key={route.id} id={route.id} />;
    case 'ingredients': return <Ingredients />;
    case 'settings': return <Settings />;
  }
}

function UpdateNotice() {
  const { updater } = useApp();
  const [hidden, setHidden] = useState('');
  const { state } = updater;
  if (state.kind === 'installing') {
    return (
      <div role="alert" className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60">
        <div className="card max-w-sm p-6 text-center">
          <h2 className="text-xl font-semibold">Installing version {state.version}</h2>
          <p className="mt-2 text-muted">Your data is backed up first. The app restarts by itself, so please do not close it.</p>
          <p className="mt-3 font-semibold tabular-nums">{state.percent === null ? 'Working…' : `${state.percent}%`}</p>
        </div>
      </div>
    );
  }
  if (state.kind !== 'available' || hidden === state.version) return null;
  return (
    <div className="no-print flex flex-wrap items-center gap-3 border-b border-line bg-accent-soft px-5 py-2" role="status">
      <span className="font-medium">Version {state.version} is ready.</span>
      <Button variant="primary" onClick={() => updater.install()}>Install and restart</Button>
      <Button variant="ghost" onClick={() => setHidden(state.version)}>Later</Button>
    </div>
  );
}

function Shell() {
  const { route, go, ready, fatal, draft } = useApp();
  if (fatal) return <div className="p-10"><h1 className="text-2xl">Recipe Manager could not open your data</h1><p className="mt-3 text-muted">{fatal}</p></div>;
  if (!ready) return <div className="p-10 text-muted">Opening your recipes…</div>;
  return (
    <div className="flex h-full">
      <nav className="no-print flex w-52 shrink-0 flex-col gap-1 border-r border-line bg-surface p-3">
        <div className="mb-4 flex items-center gap-2 px-2 pt-1 font-display text-lg font-semibold">
          <span className="text-accent"><Icon name="pot" size={24} /></span> Recipe Manager
        </div>
        {NAV.map(([page, label]) => (
          <button key={page} type="button" onClick={() => go({ page })} aria-current={SECTION[route.page] === page ? 'page' : undefined}
            className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium transition ${SECTION[route.page] === page ? 'bg-accent-soft text-ink' : 'text-muted hover:bg-soft hover:text-ink'}`}>
            <Icon name={page} /> {label}
            {page === 'planner' && draft.recipes.length > 0 && <span className="ml-auto rounded-full bg-accent px-1.5 text-xs text-accent-ink">{draft.recipes.length}</span>}
          </button>
        ))}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <UpdateNotice />
        <main className="min-w-0 flex-1 overflow-y-auto p-7">
          <div className="rise mx-auto max-w-5xl" key={route.page}><Page /></div>
        </main>
      </div>
    </div>
  );
}

export function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
