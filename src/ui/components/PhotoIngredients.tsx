import { useEffect, useState } from 'react';
import { Button, Modal } from './kit.tsx';
import { arrangeOcrLines } from '../../domain/ocrText.ts';
import { parseIngredientLine, type ParsedLine } from '../../domain/importText.ts';
import { formatQuantity } from '../../domain/format.ts';
import { imageForOcr, recognizeText } from '../platform.ts';

/** Photo in, editable text out. Nothing reaches the recipe until the user has checked it. */
export function PhotoIngredients({ onAdd, onClose }: { onAdd: (lines: ParsedLine[]) => void; onClose: () => void }) {
  const [photos, setPhotos] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const parsed = text.split('\n').map((l) => l.trim()).filter((l) => l && !/^ingredients?\s*:?$/i.test(l)).map(parseIngredientLine).filter((l) => l.displayName);

  const read = async (files: Blob[]) => {
    setBusy(true);
    setProblem('');
    try {
      for (const file of files) {
        const image = await imageForOcr(file).catch(() => {
          throw new Error('That file is not a picture this app can open. Use JPG, PNG, WebP or BMP.');
        });
        const found = arrangeOcrLines(await recognizeText(image));
        if (!found.length) throw new Error('No text was found in that picture. Try a sharper, straighter photo in good light.');
        const url = URL.createObjectURL(file);
        setPhotos((all) => [...all, url]);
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

  return (
    <Modal title="Read ingredients from a photo" onClose={onClose} wide>
      <p className="mb-3 text-muted">Choose a photo of an ingredient list, or paste a screenshot with Ctrl+V. It is read on this computer.</p>
      <input type="file" accept="image/*" multiple aria-label="Choose photo" disabled={busy} onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = '';
        if (files.length) read(files);
      }} />
      {busy && <p role="status" className="mt-3 text-muted">Reading the picture…</p>}
      {problem && <p role="alert" className="mt-3 text-danger">{problem}</p>}

      {(photos.length > 0 || text) && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="max-h-80 overflow-y-auto rounded-xl border border-line">
            {photos.map((url, i) => <img key={url} src={url} alt={`Photo ${i + 1}`} className="w-full" />)}
          </div>
          <label className="flex flex-col">
            <span className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Check the text, one ingredient per line</span>
            <textarea className="field min-h-72 flex-1 text-sm" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
        </div>
      )}
      {parsed.length > 0 && (
        <ul className="mt-3 max-h-36 overflow-y-auto rounded-xl bg-soft px-3 py-2 text-sm" aria-label="Ingredients to add">
          {parsed.map((l, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span>{l.displayName}{l.preparation && <span className="text-muted">, {l.preparation}</span>}</span>
              <span className="shrink-0 font-semibold">{formatQuantity(l.quantity, l.unit)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!parsed.length || busy} onClick={() => { onAdd(parsed); onClose(); }}>
          Add {parsed.length || ''} ingredient{parsed.length === 1 ? '' : 's'}
        </Button>
      </div>
    </Modal>
  );
}
