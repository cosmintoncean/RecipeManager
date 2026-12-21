import { useEffect, useState } from 'react';
import { useApp } from '../store.tsx';
import { Button, Field, Modal } from './kit.tsx';
import { emptyLine, emptyRecipe } from '../../data/recipes.ts';
import { parseRecipeText } from '../../domain/importText.ts';
import { combineRecipes, parseSpoken } from '../../domain/spoken.ts';
import { arrangeOcrLines } from '../../domain/ocrText.ts';
import { cleanLink } from '../../domain/links.ts';
import type { Recipe } from '../../domain/types.ts';
import { imageForOcr, recognizeText, speechStatus, transcribeAudio } from '../platform.ts';
import { readAudio, readScreenText } from '../video.ts';
import { SpeechModel } from './SpeechModel.tsx';

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A caption, screenshots or both become one draft recipe, which the user checks before saving. */
export function ImportRecipe({ onClose }: { onClose: () => void }) {
  const { go, data } = useApp();
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [speech, setSpeech] = useState('');
  const [stage, setStage] = useState('');
  const [video, setVideo] = useState<File | null>(null);
  const [needsModel, setNeedsModel] = useState(false);
  const parsed = combineRecipes(parseRecipeText(text), parseSpoken(speech));

  const listen = async (file: File) => {
    setStage('Preparing the sound…');
    const samples = await readAudio(file);
    if (!samples) { setStage(''); setProblem('No sound was found in that video, so only the on-screen text was read.'); return; }
    setStage('Listening… 0%');
    const said = await transcribeAudio(samples, data.settings.speechLanguage, (p) => setStage(`Listening… ${p}%`));
    setSpeech((before) => [before.trim(), said].filter(Boolean).join(' '));
  };

  const readVideo = async (file: File) => {
    setBusy(true);
    setProblem('');
    setNeedsModel(false);
    setVideo(file);
    try {
      const lines = await readScreenText(file, (done, total) => setStage(`Reading text on screen… ${done}/${total}`));
      if (lines.length) setText((before) => [before.trim(), lines.join('\n')].filter(Boolean).join('\n'));
      if (await speechStatus().then((s) => s.installed)) await listen(file);
      else setNeedsModel(true);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setStage('');
      setBusy(false);
    }
  };

  const listenAfterDownload = async (installed: boolean) => {
    if (!installed || !video || !needsModel) return;
    setNeedsModel(false);
    setBusy(true);
    try { await listen(video); } catch (error) { setProblem(error instanceof Error ? error.message : String(error)); } finally { setStage(''); setBusy(false); }
  };

  const read = async (files: Blob[]) => {
    setBusy(true);
    setProblem('');
    try {
      for (const file of files) {
        const image = await imageForOcr(file).catch(() => {
          throw new Error('That file is not a picture this app can open. Use JPG, PNG, WebP or BMP.');
        });
        const found = arrangeOcrLines(await recognizeText(image));
        if (!found.length) throw new Error('No text was found in that picture. Try a sharper screenshot.');
        setText((before) => [before.trim(), found.join('\n')].filter(Boolean).join('\n'));
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const images = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
      if (images.length) {
        event.preventDefault();
        read(images);
      }
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, []);

  const open = () => {
    const { ingredients, instructions, name, description, prepTime, cookTime } = parsed;
    const recipe: Recipe = {
      ...emptyRecipe(),
      name,
      description,
      prepTime,
      cookTime,
      sourceUrl: cleanLink(link) || parsed.sourceUrl,
      defaultPortions: parsed.portions || 2,
      instructions: instructions.length ? instructions : [''],
      ingredients: ingredients.length ? ingredients.map((i) => ({ ...emptyLine(), ...i })) : [emptyLine()],
    };
    onClose();
    go({ page: 'edit', initial: recipe });
  };

  return (
    <Modal title="Import a recipe" onClose={onClose} wide>
      <p className="mb-3 text-muted">Paste a caption or recipe text, add screenshots or a screen recording, or any mix. You can check everything before saving.</p>
      <Field label="Link to the reel or page (optional)"><input className="field" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" /></Field>
      {link.trim() && !cleanLink(link) && <p role="alert" className="mt-1 text-danger">That is not a web link, so it will not be saved.</p>}
      <textarea autoFocus aria-label="Recipe text" className="field mt-3 h-56 text-sm" value={text} onChange={(e) => setText(e.target.value)}
        placeholder={'Pancakes\nServes 4\nIngredients\n250 g flour\n2 eggs\nMethod\nMix and fry.'} />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="text-xs text-muted">Screenshots, in reading order (or paste with Ctrl+V):</span>
        <input type="file" accept="image/*" multiple aria-label="Add screenshots" disabled={busy} onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) read(files);
        }} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <span className="text-xs text-muted">Screen recording (MP4, up to 20 minutes):</span>
        <input type="file" accept="video/*" aria-label="Add screen recording" disabled={busy} onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) readVideo(file);
        }} />
      </div>
      {needsModel && (
        <div className="mt-2 rounded-xl bg-soft p-3 text-sm">
          <p className="mb-2">The text on screen was read. To also write down what is said, this computer needs the speech model once.</p>
          <SpeechModel onChange={listenAfterDownload} />
        </div>
      )}
      {busy && <p role="status" className="mt-2 text-muted">{stage || 'Reading the picture…'}</p>}
      {problem && <p role="alert" className="mt-2 text-danger">{problem}</p>}
      {speech && (
        <label className="mt-3 block">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">What was said (fix any mistakes)</span>
          <textarea className="field h-24 text-sm" value={speech} onChange={(e) => setSpeech(e.target.value)} />
        </label>
      )}
      {(text.trim() || speech.trim()) && (
        <p role="status" className="mt-3 rounded-xl bg-soft px-3 py-2 text-sm">
          Found {parsed.name ? <strong>{parsed.name}</strong> : 'no title'}, {count(parsed.ingredients.length, 'ingredient')} and {count(parsed.instructions.length, 'step')}.
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!(text.trim() || speech.trim()) || busy} onClick={open}>Review recipe</Button>
      </div>
    </Modal>
  );
}
