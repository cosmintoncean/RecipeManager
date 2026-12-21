import { invoke } from '@tauri-apps/api/core';
import type { Db } from '../data/db.ts';
import type { OcrLine } from '../domain/ocrText.ts';

export const tauriDb: Db = {
  all: <T,>(sql: string, params: unknown[] = []) => invoke<T[]>('db_all', { sql, params }),
  batch: (statements) => invoke('db_batch', { statements: statements.map((s) => ({ sql: s.sql, params: s.params ?? [] })) }),
};

export const saveTextFile = (defaultName: string, extension: string, contents: string) =>
  invoke<boolean>('save_text_file', { defaultName, extension, contents });
export const openTextFile = (extension: string) => invoke<string | null>('open_text_file', { extension });
export const writeSafetyBackup = (contents: string, prefix = 'before-restore') => invoke('write_safety_backup', { contents, prefix });
/** Opens a web link in the default browser. */
export const openLink = (url: string) => invoke('open_link', { url });
export const dataDir = () => invoke<string>('data_dir');

/** Runs Windows' own text recognition on this computer; the picture is not sent anywhere. */
export const recognizeText = (image: Uint8Array) => invoke<OcrLine[]>('recognize_text', image);

export const safeFileName = (name: string) => name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim() || 'export';

/** Shrinks a photo so the database (and every backup) stays small. */
/** A PNG no larger than the text recogniser accepts, turned upright from the camera's rotation flag. */
export async function imageForOcr(file: Blob, maxSize = 2500): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Empty image'))), 'image/png'));
  return new Uint8Array(await png.arrayBuffer());
}

export async function readImage(file: File, maxSize = 1100): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}
