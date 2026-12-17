import { parseQuantity } from './format.ts';
import { canonicalUnit, isKnownUnit } from './units.ts';

export interface ParsedLine {
  displayName: string;
  quantity: number | null;
  unit: string;
  preparation: string;
}

export interface ParsedRecipe {
  name: string;
  portions: number | null;
  ingredients: ParsedLine[];
  instructions: string[];
}

export function parseIngredientLine(raw: string): ParsedLine {
  let text = raw.replace(/^\s*(?:[-*•▢]|\d+[.)](?=\s))\s*/, '').trim();
  let preparation = '';
  const comma = /^(.*?),\s+(.*)$/.exec(text);
  if (comma) {
    text = comma[1].trim();
    preparation = comma[2].trim();
  }
  const taste = /^(.*?)\s*\(?\bto taste\b\)?$/i.exec(text);
  if (taste) return { displayName: taste[1].trim(), quantity: null, unit: 'to taste', preparation };

  let quantity: number | null = null;
  let unit = '';
  const amount = /^(\d+\s+\d+\/\d+|\d+\/\d+|\d*[.,]?\d+\s*[⅛¼⅓½⅔¾]?|[⅛¼⅓½⅔¾])\s*(.*)$/.exec(text);
  if (amount) {
    quantity = parseQuantity(amount[1]);
    text = amount[2];
    const word = /^([A-Za-z]+)\.?\s+(.+)$/.exec(text);
    if (word && isKnownUnit(word[1])) {
      unit = canonicalUnit(word[1]);
      text = word[2].replace(/^of\s+/i, '');
    } else {
      unit = 'piece';
    }
  }
  if (!amount) {
    const after = /^(.*?[^\d\s])[\s.:…·–—-]*\s(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?\s*[⅛¼⅓½⅔¾]?|[⅛¼⅓½⅔¾])\s*([A-Za-z]+)\.?$/.exec(text);
    if (after && isKnownUnit(after[3])) {
      text = after[1].replace(/[\s.:…·–—-]+$/, '');
      quantity = parseQuantity(after[2]);
      unit = canonicalUnit(after[3]);
    }
  }
  return { displayName: text.trim(), quantity, unit, preparation };
}

const INGREDIENT_HEADING = /^#*\s*ingredients?\s*:?$/i;
const STEP_HEADING = /^#*\s*(instructions?|method|directions|steps|preparation)\s*:?$/i;

/** First line is the title; "Ingredients" and "Method" headings split the rest. */
export function parseRecipeText(text: string): ParsedRecipe {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const result: ParsedRecipe = { name: '', portions: null, ingredients: [], instructions: [] };
  const hasHeadings = lines.some((l) => INGREDIENT_HEADING.test(l));
  let section: 'intro' | 'ingredients' | 'steps' = 'intro';
  for (const [index, line] of lines.entries()) {
    if (INGREDIENT_HEADING.test(line)) { section = 'ingredients'; continue; }
    if (STEP_HEADING.test(line)) { section = 'steps'; continue; }
    const serves = /^(?:serves|servings|portions|yield)\s*:?\s*(\d+)|^(\d+)\s+(?:servings|portions)$/i.exec(line);
    if (serves) { result.portions = Number(serves[1] ?? serves[2]); continue; }
    if (index === 0) { result.name = line.replace(/^#+\s*/, ''); continue; }
    if (section === 'steps') result.instructions.push(line.replace(/^(?:step\s*)?\d+[.):]\s*|^[-*•]\s*/i, ''));
    else if (section === 'ingredients' || !hasHeadings) result.ingredients.push(parseIngredientLine(line));
  }
  return result;
}
