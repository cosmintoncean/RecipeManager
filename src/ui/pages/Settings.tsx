import { useEffect, useState, type ReactNode } from 'react';
import { EMPTY_DRAFT, useApp } from '../store.tsx';
import { Button, IconButton, PageHeader } from '../components/kit.tsx';
import { exportBackup, exportRecipes, importRecipes, loadExamples, restoreBackup } from '../../data/backup.ts';
import { addRecipeCategory, deleteRecipeCategory } from '../../data/ingredients.ts';
import { SpeechModel } from '../components/SpeechModel.tsx';
import { getVersion } from '@tauri-apps/api/app';
import { dataDir, openTextFile, saveTextFile, writeSafetyBackup } from '../platform.ts';

function Section({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="card mb-4 p-5">
      <h2 className="text-xl font-semibold">{title}</h2>
      {hint && <p className="mt-1 text-muted">{hint}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">{children}</div>
    </section>
  );
}

export function Settings() {
  const { data, run, db, confirm, notify, setSetting, setDraft, updater } = useApp();
  const [folder, setFolder] = useState('');
  const [version, setVersion] = useState('');
  const [category, setCategory] = useState('');
  useEffect(() => { dataDir().then(setFolder).catch(() => {}); getVersion().then(setVersion).catch(() => {}); }, []);
  const today = new Date().toISOString().slice(0, 10);
  const fail = (e: unknown) => notify(e instanceof Error ? e.message : String(e), true);

  const save = async (name: string, make: () => Promise<string>) => {
    try {
      if (await saveTextFile(name, 'json', await make())) notify('Saved');
    } catch (e) { fail(e); }
  };
  const restore = async () => {
    try {
      const json = await openTextFile('json');
      if (json === null) return;
      if (!(await confirm('Replace all data?', 'Every recipe, ingredient and list is replaced by the backup. A copy of the current data is kept in the data folder.', 'Restore'))) return;
      await writeSafetyBackup(await exportBackup(db));
      if (await run(() => restoreBackup(db, json), 'Backup restored')) setDraft(EMPTY_DRAFT);
    } catch (e) { fail(e); }
  };
  const importJson = async () => {
    try {
      const json = await openTextFile('json');
      if (json === null) return;
      let added = 0;
      if (await run(async () => { added = await importRecipes(db, json); })) notify(`Imported ${added} recipe${added === 1 ? '' : 's'}`);
    } catch (e) { fail(e); }
  };

  return (
    <>
      <PageHeader title="Settings" />
      <Section title="Appearance">
        {(['light', 'dark'] as const).map((theme) => (
          <Button key={theme} variant={data.settings.theme === theme ? 'primary' : 'secondary'} aria-pressed={data.settings.theme === theme} onClick={() => setSetting({ theme })}>{theme === 'light' ? 'Light' : 'Dark'}</Button>
        ))}
      </Section>
      <Section title="Units" hint="Spoons and cups use metric kitchen sizes: 5 ml, 15 ml and 240 ml.">
        <label className="flex items-center gap-2">
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={data.settings.promoteLargeUnits} onChange={(e) => setSetting({ promoteLargeUnits: e.target.checked })} />
          Show 1000 g and above as kg, and 1000 ml and above as litres
        </label>
      </Section>
      <Section title="Recipe categories">
        {data.categories.filter((c) => c.type === 'recipe').map((c) => (
          <span key={c.id} className="chip">{c.name}
            <IconButton icon="close" label={`Delete category ${c.name}`} className="!p-0" onClick={async () => {
              if (await confirm(`Delete category ${c.name}?`, 'Recipes in it are kept without a category.')) run(() => deleteRecipeCategory(db, c.id));
            }} />
          </span>
        ))}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(() => addRecipeCategory(db, category)).then((ok) => ok && setCategory('')); }}>
          <input className="field !w-44" aria-label="New category" placeholder="New category" value={category} onChange={(e) => setCategory(e.target.value)} />
          <button type="submit" className="rounded-xl border border-line px-3 font-medium hover:bg-soft">Add</button>
        </form>
      </Section>
      <Section title="Backup" hint="A backup holds everything: recipes, images, ingredients, lists and settings.">
        <Button icon="download" onClick={() => save(`recipe-backup-${today}.json`, () => exportBackup(db))}>Back up everything</Button>
        <Button icon="upload" onClick={restore}>Restore a backup…</Button>
      </Section>
      <Section title="Share recipes" hint="Importing adds recipes next to the ones you already have.">
        <Button icon="download" disabled={!data.recipes.length} onClick={() => save(`recipes-${today}.json`, () => exportRecipes(db))}>Export recipes (JSON)</Button>
        <Button icon="upload" onClick={importJson}>Import recipes (JSON)</Button>
        <Button onClick={() => run(() => loadExamples(db), 'Example recipes added')}>Load example recipes</Button>
      </Section>
      <Section title="Speech recognition" hint="Lets Import write down what is said in a screen recording. It runs on this computer and needs a one-time download of a speech model from Hugging Face; nothing is downloaded until you click.">
        <SpeechModel />
        <label className="flex items-center gap-2">
          Spoken language
          <select className="field !w-auto" value={data.settings.speechLanguage} onChange={(e) => setSetting({ speechLanguage: e.target.value as 'en' | 'auto' })}>
            <option value="en">English</option>
            <option value="auto">Detect automatically (less accurate)</option>
          </select>
        </label>
      </Section>
      <Section title="Updates" hint="The app asks GitHub whether a newer version exists. Nothing about you or your recipes is sent. Updates are signed, so the app refuses a file that is not from its maker, and your data is backed up first.">
        <label className="flex w-full items-center gap-2">
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={data.settings.checkForUpdates} onChange={(e) => setSetting({ checkForUpdates: e.target.checked })} />
          Check for updates when the app starts
        </label>
        <label className="flex w-full items-center gap-2">
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" disabled={!data.settings.checkForUpdates} checked={data.settings.autoInstallUpdates} onChange={(e) => setSetting({ autoInstallUpdates: e.target.checked })} />
          Install updates automatically (otherwise you are asked first)
        </label>
        <Button icon="download" disabled={updater.state.kind === 'checking' || updater.state.kind === 'installing'} onClick={() => updater.checkNow('manual')}>Check for updates now</Button>
        {updater.state.kind === 'available' && <Button variant="primary" onClick={() => updater.install()}>Install version {updater.state.version} and restart</Button>}
        <p role="status" className="w-full text-muted">
          {updater.state.kind === 'checking' && 'Checking…'}
          {updater.state.kind === 'current' && 'You have the latest version.'}
          {updater.state.kind === 'available' && `Version ${updater.state.version} is available.${updater.state.notes ? ` ${updater.state.notes}` : ''}`}
          {updater.state.kind === 'error' && <span className="text-danger">{updater.state.message}</span>}
        </p>
      </Section>
      <Section title="About" hint="Everything is stored on this computer. No account is needed, and the only network use is the update check above.">
        <p className="text-muted">Version {version}{folder && <> · Data folder: <code className="select-all">{folder}</code></>}</p>
      </Section>
    </>
  );
}
