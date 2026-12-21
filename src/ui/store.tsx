import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { migrate } from '../data/schema.ts';
import { listCategories, listDistinctPairs, listIngredients } from '../data/ingredients.ts';
import { listRecipes } from '../data/recipes.ts';
import { listSessions, saveSession, snapshotOf } from '../data/sessions.ts';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '../data/settings.ts';
import type { Category, Ingredient, PlanningRecipe, PlanningSession, Recipe } from '../domain/types.ts';
import { exportBackup } from '../data/backup.ts';
import { tauriDb, writeSafetyBackup } from './platform.ts';
import { useUpdater } from './updates.ts';
import { Button, Modal } from './components/kit.tsx';

export type Route =
  | { page: 'dashboard' | 'recipes' | 'planner' | 'lists' | 'ingredients' | 'settings' }
  | { page: 'recipe' | 'list'; id: string }
  | { page: 'edit'; id?: string; initial?: Recipe };

export interface Draft {
  sessionId: string | null;
  name: string;
  recipes: PlanningRecipe[];
}

interface Data {
  categories: Category[];
  ingredients: Ingredient[];
  distinct: Set<string>;
  recipes: Recipe[];
  sessions: PlanningSession[];
  settings: Settings;
}

const EMPTY: Data = { categories: [], ingredients: [], distinct: new Set(), recipes: [], sessions: [], settings: DEFAULT_SETTINGS };
export const EMPTY_DRAFT: Draft = { sessionId: null, name: '', recipes: [] };

interface Confirmation {
  title: string;
  body: string;
  action: string;
  resolve: (ok: boolean) => void;
}

function useAppState() {
  const [data, setData] = useState<Data>(EMPTY);
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState('');
  const [route, setRoute] = useState<Route>({ page: 'dashboard' });
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      return { ...EMPTY_DRAFT, ...JSON.parse(localStorage.getItem('planner-draft') ?? '{}') };
    } catch {
      return EMPTY_DRAFT;
    }
  });
  const dataRef = useRef(data);
  dataRef.current = data;
  const dirty = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const notify = useCallback((text: string, error = false) => setToast({ text, error }), []);

  const reload = useCallback(async () => {
    const [categories, ingredients, distinct, recipes, sessions, settings] = await Promise.all([
      listCategories(tauriDb), listIngredients(tauriDb), listDistinctPairs(tauriDb), listRecipes(tauriDb),
      listSessions(tauriDb), loadSettings(tauriDb),
    ]);
    const next = { categories, ingredients, distinct, recipes, sessions, settings };
    dataRef.current = next;
    setData(next);
  }, []);

  /** Writes run one at a time, then the screen is refreshed from the database. */
  const run = useCallback(
    (task: () => Promise<unknown>, done?: string): Promise<boolean> => {
      const result = queue.current.then(async () => {
        try {
          await task();
          await reload();
          if (done) notify(done);
          return true;
        } catch (error) {
          notify(error instanceof Error ? error.message : String(error), true);
          return false;
        }
      });
      queue.current = result;
      return result;
    },
    [reload, notify],
  );

  useEffect(() => {
    migrate(tauriDb).then(reload).then(() => setReady(true)).catch((e) => setFatal(String(e?.message ?? e)));
  }, [reload]);

  useEffect(() => localStorage.setItem('planner-draft', JSON.stringify(draft)), [draft]);
  useEffect(() => {
    document.documentElement.dataset.theme = data.settings.theme;
  }, [data.settings.theme]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.error ? 7000 : 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  const confirm = useCallback(
    (title: string, body: string, action = 'Delete') =>
      new Promise<boolean>((resolve) => setConfirmation({ title, body, action, resolve })),
    [],
  );

  const go = useCallback(
    async (next: Route) => {
      if (dirty.current && !(await confirm('Discard changes?', 'This recipe has unsaved changes.', 'Discard'))) return;
      dirty.current = false;
      setRoute(next);
    },
    [confirm],
  );

  /** Applies a change on screen at once and saves it in order. */
  const updateSession = useCallback(
    (id: string, change: (s: PlanningSession) => PlanningSession) => {
      const current = dataRef.current.sessions.find((s) => s.id === id);
      if (!current) return;
      const next = change(current);
      const updated = { ...dataRef.current, sessions: dataRef.current.sessions.map((s) => (s.id === id ? next : s)) };
      dataRef.current = updated;
      setData(updated);
      const result = queue.current.then(() => saveSession(tauriDb, next)).catch(async (e) => {
        notify(String(e), true);
        await reload();
      });
      queue.current = result;
    },
    [notify, reload],
  );

  const addToPlan = useCallback((recipe: Recipe, multiplier = 1) => {
    const entry: PlanningRecipe = {
      id: crypto.randomUUID(),
      recipeId: recipe.id,
      multiplier,
      snapshot: snapshotOf(recipe, dataRef.current.ingredients),
    };
    setDraft((d) =>
      d.recipes.some((r) => r.recipeId === recipe.id)
        ? { ...d, recipes: d.recipes.map((r) => (r.recipeId === recipe.id ? { ...r, multiplier } : r)) }
        : { ...d, recipes: [...d.recipes, entry] },
    );
  }, []);

  const setSetting = useCallback(
    (patch: Partial<Settings>) => run(() => saveSettings(tauriDb, patch)),
    [run],
  );

  const updater = useUpdater({
    ready,
    enabled: data.settings.checkForUpdates,
    automatic: data.settings.autoInstallUpdates,
    beforeInstall: async () => { await writeSafetyBackup(await exportBackup(tauriDb), 'before-update'); },
  });
  /** Installing restarts the app, so unsaved edits are asked about first. */
  const installUpdate = useCallback(async () => {
    if (dirty.current && !(await confirm('Install the update now?', 'This recipe has unsaved changes, and the app restarts to update.', 'Install'))) return;
    dirty.current = false;
    await updater.install();
  }, [confirm, updater.install]);

  const answer = (ok: boolean) => {
    confirmation?.resolve(ok);
    setConfirmation(null);
  };

  const dialogs = (
    <>
      {confirmation && (
        <Modal title={confirmation.title} onClose={() => answer(false)}>
          <p className="text-muted">{confirmation.body}</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => answer(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => answer(true)}>{confirmation.action}</Button>
          </div>
        </Modal>
      )}
      {toast && (
        <div role="status" popover="manual" ref={(el) => { if (el && !el.matches(':popover-open')) el.showPopover(); }} key={toast.text} className={`no-print rise fixed inset-auto bottom-5 right-5 m-0 max-w-md border-0 rounded-xl px-4 py-3 shadow-lg ${toast.error ? 'bg-danger text-surface' : 'bg-ink text-bg'}`}>
          {toast.text}
        </div>
      )}
    </>
  );

  return { db: tauriDb, data, ready, fatal, route, go, run, notify, confirm, draft, setDraft, addToPlan, updateSession, setSetting, dirty, dialogs, updater: { ...updater, install: installUpdate } };
}

const Context = createContext<ReturnType<typeof useAppState> | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const state = useAppState();
  return (
    <Context.Provider value={state}>
      {children}
      {state.dialogs}
    </Context.Provider>
  );
}

export const useApp = () => useContext(Context)!;
