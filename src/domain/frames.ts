const key = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const digits = (text: string) => text.replace(/\D+/g, '');

export function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** The same line seen twice: identical, one a cut-off copy of the other, or off by a recognition slip. */
function same(a: string, b: string): boolean {
  if (digits(a) !== digits(b)) return false; // "1 tbsp oil" and "2 tbsp oil" are different lines
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length >= 4 && short.length >= long.length * 0.6 && long.includes(short)) return true;
  return short.length >= 6 && distance(a, b) <= Math.floor(long.length * 0.15);
}

/**
 * Text read from many video frames repeats itself, often half drawn or slightly misread. This keeps each line
 * once, in order of first appearance, preferring the most complete version seen.
 */
export function mergeFrameLines(frames: string[][]): string[] {
  const kept: { text: string; key: string }[] = [];
  for (const lines of frames) {
    for (const text of lines) {
      const k = key(text);
      if (k.length < 3) continue;
      const at = kept.findIndex((line) => same(line.key, k));
      if (at < 0) kept.push({ text, key: k });
      else if (k.length > kept[at].key.length) kept[at] = { text, key: k };
    }
  }
  return kept.map((line) => line.text);
}

/** True when two small pictures differ enough to be worth reading again. Both are grey values, same size. */
export function framesDiffer(a: Uint8Array, b: Uint8Array, threshold = 4): boolean {
  let total = 0;
  for (let i = 0; i < a.length; i++) total += Math.abs(a[i] - b[i]);
  return total / a.length > threshold;
}
