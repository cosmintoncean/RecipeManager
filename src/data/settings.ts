import { type Db, stmt } from './db.ts';

export interface Settings {
  theme: 'light' | 'dark';
  promoteLargeUnits: boolean;
  recipeView: 'grid' | 'list';
  groupShoppingList: boolean;
  checkForUpdates: boolean;
  autoInstallUpdates: boolean;
  speechLanguage: 'en' | 'auto';
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'light', promoteLargeUnits: true, recipeView: 'grid', groupShoppingList: true,
  checkForUpdates: true, autoInstallUpdates: true, speechLanguage: 'en',
};

export async function loadSettings(db: Db): Promise<Settings> {
  const rows = await db.all<{ key: string; value: string }>('SELECT key, value FROM app_setting');
  const stored = Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value)]));
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function saveSettings(db: Db, patch: Partial<Settings>): Promise<void> {
  await db.batch(
    Object.entries(patch).map(([key, value]) =>
      stmt('INSERT INTO app_setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        key, JSON.stringify(value)),
    ),
  );
}
