import { canonicalUnit, isKnownUnit } from './units.ts';

/** One run of text found in a picture, with its position in pixels. */
export interface OcrLine {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const AMOUNT = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?\s*[⅛¼⅓½⅔¾]?|[⅛¼⅓½⅔¾])`;
const AMOUNT_ONLY = new RegExp(String.raw`^${AMOUNT}\s*([A-Za-z]+)?\.?$`);

function isAmountOnly(text: string): boolean {
  const match = AMOUNT_ONLY.exec(text);
  return !!match && (!match[1] || isKnownUnit(canonicalUnit(match[1])));
}

/** Fixes the digit look-alikes recognition commonly produces next to units. */
export function tidyOcr(text: string): string {
  return text
    .replace(/^[\s•●▪◦□☐*·«»-]+/, '')
    .replace(/(\d)[Oo](?=[\dOo]*\s*(?:g|kg|mg|ml|l)\b)/g, '$10')
    .replace(/^[lI|](?=\s*(?:kg|g|ml|l|tsp|tbsp|cups?)\b)/, '1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Puts recognised fragments back into ingredient lines. A table with names in one column and amounts in
 * another arrives as separate fragments, so fragments on one row are joined when one is just an amount.
 */
export function arrangeOcrLines(lines: OcrLine[]): string[] {
  const rows: OcrLine[][] = [];
  for (const line of [...lines].sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2))) {
    const middle = line.y + line.height / 2;
    const row = rows.at(-1);
    const first = row?.[0];
    if (first && Math.abs(middle - (first.y + first.height / 2)) < Math.min(first.height, line.height) * 0.6) row.push(line);
    else rows.push([line]);
  }

  return rows.flatMap((row) => {
    const parts = row.sort((a, b) => a.x - b.x).map((l) => tidyOcr(l.text)).filter(Boolean);
    const joined: string[] = [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const previous = joined.at(-1);
      // Amount before its name ("250 g" | "Flour").
      if (isAmountOnly(part) && i + 1 < parts.length && !isAmountOnly(parts[i + 1])) joined.push(`${part} ${parts[++i]}`);
      // Amount after its name ("Flour" | "250 g").
      else if (isAmountOnly(part) && previous) joined[joined.length - 1] = `${previous} ${part}`;
      else joined.push(part);
    }
    return joined;
  });
}
