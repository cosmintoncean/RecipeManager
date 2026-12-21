import { parseQuantity } from './format.ts';
import { canonicalUnit, isKnownUnit } from './units.ts';
import { cleanLink, findLink } from './links.ts';

export interface ParsedLine {
  displayName: string;
  quantity: number | null;
  unit: string;
  preparation: string;
  /** Where a line came from, when that needs checking, such as "heard in the video". */
  notes?: string;
}

export interface ParsedRecipe {
  name: string;
  description: string;
  sourceUrl: string;
  prepTime: number | null;
  cookTime: number | null;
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
  const spread = /^(\d+(?:[.,]\d+)?)\s*(?:-|–|to)\s*(\d+(?:[.,]\d+)?)(?=\s|[A-Za-z])/.exec(text);
  if (spread) {
    text = spread[1] + text.slice(spread[0].length);
    preparation = [`up to ${spread[2]}`, preparation].filter(Boolean).join(', ');
  }
  text = text.replace(/^an?\s+(?=(?:pinch|handful|clove|can|slice|bunch)\b)/i, '1 ');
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

const INGREDIENT_HEADING = /^(?:(?:the\s+)?ingredients?(?:\s+list)?|you(?:['’]ll| will)? need|what you(?:['’]ll)? need|shopping list)\b\s*(?:\([^)]*\)|for [^:]{1,30})?\s*(?::\s*(.*))?$/i;
const STEP_HEADING = /^(?:instructions?|method|directions|steps|preparation|how to(?: make(?: it)?)?)\s*(?::\s*(.*))?$/i;
const PART_HEADING = /^(?:for (?:the )?[^\d:]{1,30}:?|[^\d:.]{1,30}:)$/i;
const NOTES_HEADING = /^(?:notes?|tips?)\s*:\s*(.*)$/i;
/** Lines that are about the post, not the food. */
const CHATTER = /^(?:follow\b.*|.*\bfollow (?:me )?for\b.*|save (?:this|for later)\b.*|share (?:this|with)\b.*|like (?:and|&) .*|double tap\b.*|tag (?:a |some|your ).*|comment\b.*\b(?:recipe|below|link)\b.*|.*\blink in (?:my |the )?bio\b.*|full recipe\b.*|enjoy[!.\s]*)$/i;
const VERB = /^(?:then\s+|now\s+|next\s+|first\s+)?(?:add|mix|stir|whisk|bake|cook|boil|simmer|fry|saute|sauté|heat|preheat|chop|slice|dice|pour|combine|place|put|serve|season|toss|drain|fold|knead|let|leave|spread|top|roast|grill|blend|melt|bring|transfer|cover|remove|cut|peel|marinate|sprinkle|layer|shape|roll|brown|sear|reduce|garnish|refrigerate|chill|whip|beat)\b/i;

/** Takes emoji, hashtags and list marks off a line, keeping step numbers such as 1️⃣. */
function clean(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/(\d)\uFE0F?\u20E3/g, '$1. ')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\uFE0F\u200D]/gu, ' ')
    .replace(/(^|\s)[#@](?=[\p{L}\p{N}_])[\p{L}\p{N}_.]+/gu, '$1')
    .replace(/^\s*#+\s+/, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s|•●▪◦‣□☐✓✔➡→*·«»>~-]+/, '')
    .replace(/[\s|•·]+$/, '')
    .trim();
}

const unnumbered = (line: string) => line.replace(/^(?:step\s*)?\d+\s*[.):](?!\d)\s*|^(?:step\s+\d+)\s*[-–]?\s*/i, '');

function looksLikeIngredient(line: string): boolean {
  if (line.length > 80 || /[.!?]$/.test(line.replace(/\b(?:tbsp|tsp|oz|lb)\.$/i, ''))) return false;
  if (/\bto taste\b/i.test(line)) return true;
  const parsed = parseIngredientLine(line);
  return parsed.quantity !== null && !!parsed.displayName && !/^(?:min|minutes?|hours?|°|degrees)\b/i.test(parsed.displayName);
}

const looksLikeStep = (line: string) => {
  const text = unnumbered(line);
  return (VERB.test(text) && text.split(' ').length > 2) || text.length > 80 || (/[.!]$/.test(text) && text.split(' ').length > 4);
};

/** A caption lists several things on one line: "200 g flour, 2 eggs, milk". */
function splitList(text: string): string[] {
  const parts = text.split(/\s*[;•|]\s*|,\s+(?=\d|[⅛¼⅓½⅔¾]|an? )/).map(clean).filter(Boolean);
  return parts.length > 1 ? parts : [text];
}

/**
 * Reads a recipe from a tidy text, a social media caption or text recognised in screenshots.
 * "Ingredients" and "Method" headings are used when present; otherwise each line is judged by its shape.
 */
export function parseRecipeText(text: string): ParsedRecipe {
  const result: ParsedRecipe = {
    name: '', description: '', sourceUrl: cleanLink(findLink(text)), portions: null, prepTime: null, cookTime: null,
    ingredients: [], instructions: [],
  };
  const lines = text.replace(/https?:\/\/\S+/gi, ' ').split(/\r?\n|\s+[•●▪]\s+/).map(clean)
    .filter((l) => /[\p{L}\p{N}]/u.test(l) && !CHATTER.test(l));
  const hasIngredientHeading = lines.some((l) => INGREDIENT_HEADING.test(l));
  let section: 'intro' | 'ingredients' | 'steps' | 'notes' = 'intro';
  const intro: string[] = [];

  const addIngredients = (line: string) => {
    for (const part of splitList(line)) {
      const parsed = parseIngredientLine(part);
      if (parsed.displayName) result.ingredients.push(parsed);
    }
  };
  const addStep = (line: string) => {
    const step = unnumbered(line);
    if (!step) return;
    const previous = result.instructions.at(-1);
    // A screenshot wraps long sentences: a line starting in lower case continues the one above.
    if (previous && /^\p{Ll}/u.test(step) && step === line && !/[.!?]$/.test(previous)) result.instructions[result.instructions.length - 1] = `${previous} ${step}`;
    else result.instructions.push(step);
  };

  for (const line of lines) {
    const short = line.length <= 60;
    const serves = short && /\b(?:serves|servings|portions|yields?|makes)\s*:?\s*(\d+)|^(\d+)\s+(?:servings|portions)\b/i.exec(line);
    if (serves) result.portions = Number(serves[1] ?? serves[2]);
    let timed = false;
    if (short) {
      for (const [, kind, value, unit] of line.matchAll(/\b(prep|cook|bake)(?:ping|ing)?(?:\s*time)?\s*:?\s*(\d+)\s*(h|hr|hours?|m|mins?|minutes?)\b/gi)) {
        if (/^\s*(?:for|at)\b/i.test(line.slice(line.indexOf(value) + value.length + unit.length + 1))) continue;
        const total = Number(value) * (/^h/i.test(unit) ? 60 : 1);
        if (/^prep/i.test(kind)) result.prepTime = total;
        else result.cookTime = total;
        timed = true;
      }
    }

    const ingredientHeading = INGREDIENT_HEADING.exec(line);
    if (ingredientHeading) {
      section = 'ingredients';
      if (ingredientHeading[1] && !serves) addIngredients(ingredientHeading[1]);
      continue;
    }
    const stepHeading = STEP_HEADING.exec(line);
    if (stepHeading) {
      section = 'steps';
      if (stepHeading[1]) addStep(stepHeading[1]);
      continue;
    }
    const note = NOTES_HEADING.exec(line);
    if (note) {
      section = 'notes';
      if (note[1]) intro.push(note[1]);
      continue;
    }
    if ((serves || timed) && /^(?:serves|servings|portions|yields?|makes|prep|cook|bake|total|\d+\s+(?:servings|portions))/i.test(line)) continue;

    if (section === 'notes') { intro.push(line); continue; }
    if (PART_HEADING.test(line)) {
      if (section === 'intro' && result.name) section = 'ingredients';
      if (section !== 'intro') continue;
    }
    if (!result.name && section === 'intro' && !looksLikeIngredient(line) && !/^\d+\s*[.)]/.test(line)) {
      const sentence = line.length > 70 ? /^(.{3,70}?[.!?:])\s+(.*)$/.exec(line) : null;
      result.name = (sentence ? sentence[1] : line).replace(/[\s:.!,|-]+$/, '');
      if (sentence) intro.push(sentence[2]);
      continue;
    }

    if (section === 'steps') addStep(line);
    else if (section === 'ingredients') {
      if (looksLikeStep(line) && result.ingredients.length && !looksLikeIngredient(line)) { section = 'steps'; addStep(line); }
      else addIngredients(line);
    } else if (hasIngredientHeading) intro.push(line);
    else if (looksLikeIngredient(line)) addIngredients(line);
    else if (looksLikeStep(line)) {
      if (result.ingredients.length || /^\d+\s*[.)]/.test(line)) { section = 'steps'; addStep(line); }
      else intro.push(line);
    } else if (result.ingredients.length && line.split(' ').length <= 5) addIngredients(line);
    else intro.push(line);
  }
  result.description = intro.join('\n');
  return result;
}
