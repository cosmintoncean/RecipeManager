import { useEffect, useState } from 'react';
import { useApp } from '../store.tsx';
import { Button, Field, Modal } from './kit.tsx';
import { emptyLine, emptyRecipe } from '../../data/recipes.ts';
import { parseRecipeText } from '../../domain/importText.ts';
import { arrangeOcrLines } from '../../domain/ocrText.ts';
import { cleanLink } from '../../domain/links.ts';
import type { Recipe } from '../../domain/types.ts';
import { imageForOcr, recognizeText } from '../platform.ts';

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A caption, screenshots or both become one draft recipe, which the user checks before saving. */
export function ImportRecipe({ onClose }: { onClose: () => void }) {
  const { go } = useApp();
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const parsed = parseRecipeText(text);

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
      <p className="mb-3 text-muted">Paste a caption or recipe text, add screenshots, or both. You can check everything before saving.</p>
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
      {busy && <p role="status" className="mt-2 text-muted">Reading the picture…</p>}
      {problem && <p role="alert" className="mt-2 text-danger">{problem}</p>}
      {text.trim() && (
        <p role="status" className="mt-3 rounded-xl bg-soft px-3 py-2 text-sm">
          Found {parsed.name ? <strong>{parsed.name}</strong> : 'no title'}, {count(parsed.ingredients.length, 'ingredient')} and {count(parsed.instructions.length, 'step')}.
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!text.trim() || busy} onClick={open}>Review recipe</Button>
      </div>
    </Modal>
  );
}
