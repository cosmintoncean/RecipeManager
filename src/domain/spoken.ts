import { UNITS, canonicalUnit } from './units.ts';
import { parseIngredientLine, type ParsedLine, type ParsedRecipe } from './importText.ts';
import { normalizeName } from './normalize.ts';
import { distance } from './frames.ts';

const ONES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
  twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** "two and a half cups" becomes "2.5 cups": speech comes back with words where recipes have digits. */
export function numberWordsToDigits(text: string): string {
  const ones = Object.keys(ONES).join('|');
  const tens = Object.keys(TENS).join('|');
  return text
    .replace(new RegExp(String.raw`\b(${tens})(?:[\s-]+(${ones}))?\b|\b(${ones})\b`, 'gi'), (_, t, o, n) =>
      String(t ? TENS[t.toLowerCase()] + (o ? ONES[o.toLowerCase()] : 0) : ONES[n.toLowerCase()]))
    .replace(/\b(\d+(?:\.\d+)?)\s+and\s+a\s+half\b/gi, (_, n) => String(Number(n) + 0.5))
    .replace(/\b(\d+)\s+quarters?\b/gi, (_, n) => String(Number(n) * 0.25))
    .replace(/\b(\d+)\s+thirds?\b/gi, (_, n) => String(Math.round((Number(n) / 3) * 100) / 100))
    .replace(/\b(?:a|one)\s+quarter(?:\s+of)?\b/gi, '0.25')
    .replace(/\b(?:a|one)\s+third(?:\s+of)?\b/gi, '0.33')
    .replace(/\b(?:half(?:\s+an?|\s+of\s+an?)?|a\s+half(?:\s+of)?)\b/gi, '0.5')
    .replace(/\ba\s+couple\s+of\b/gi, '2')
    .replace(/\ba\s+dozen\b/gi, '12');
}

const UNIT_WORDS = [...new Set(UNITS.filter((u) => u.family !== 'taste').flatMap((u) => [u.id, ...u.aliases]))]
  .sort((a, b) => b.length - a.length)
  .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');
const STOP = String.raw`(?!(?:and|then|to|in|into|with|for|until|on|over|or|so|the|a|an|of|is|are|it|that|which|while|when|until|per)\b)`;
const NAME = String.raw`([a-z][a-z'’-]*(?:\s+${STOP}[a-z][a-z'’-]*){0,2})`;
const MEASURED = new RegExp(String.raw`(?<![\w.])(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?|an?)\s*(${UNIT_WORDS})\b\.?\s+(?:of\s+)?${NAME}`, 'gi');
const COUNTED = new RegExp(String.raw`(?:^|[,;:]\s*|\b(?:and|add|use|take|need|crack|chop|slice|dice|with)\s+)(\d+)\s+${STOP}(?!(?:min|sec|hour|hr|degree|minute|second|inch|cm|mm|percent|more|times?|people|servings?|portions?|steps?)\w*\b)${NAME}`, 'gi');

const VERB = /^(?:add|mix|stir|whisk|bake|cook|boil|simmer|fry|saute|sauté|heat|preheat|chop|slice|dice|pour|combine|place|put|serve|season|toss|drain|fold|knead|let|leave|spread|top|roast|grill|blend|melt|bring|transfer|cover|remove|cut|peel|marinate|sprinkle|layer|shape|roll|brown|sear|reduce|garnish|refrigerate|chill|whip|beat|take|set|turn|flip|crack|rinse|wash|squeeze|grate|mash|cream|flour|grease|line|dip|coat|stuff|wrap|slide|reserve|taste|check)\b/i;
const FILLER = /^(?:(?:so|and|then|now|next|first|second|third|finally|okay|ok|alright|just|also|after that|once (?:that(?:'s| is) done|done)|go ahead and|you(?:'ll| will)? (?:just |also )?(?:want to|need to|have to)|you(?:'re| are) going to|we(?:'re| are) going to|we(?:'ll| will)?|i(?:'ll| will)?|let(?:'s| us)|you|gonna)[,\s]+)+/i;
const NOT_NAMES = /^(?:it|this|that|them|these|those|everything|more|some|any|about|around)$/i;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Best-effort reading of what was said in a video: amounts with units become ingredients, and sentences that
 * start with a cooking action become steps. It is a draft; everything is shown for checking.
 */
export function parseSpoken(transcript: string): ParsedRecipe {
  const result: ParsedRecipe = {
    name: '', description: '', sourceUrl: '', portions: null, prepTime: null, cookTime: null, ingredients: [], instructions: [],
  };
  const text = numberWordsToDigits(transcript.replace(/\s+/g, ' ').trim());
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/).map((s) => s.trim()).filter(Boolean);
  const seen = new Set<string>();

  const addIngredient = (quantity: string, unit: string, rawName: string) => {
    const name = rawName.replace(/[\s,.-]+$/, '').trim();
    if (!name || NOT_NAMES.test(name)) return;
    const q = /^an?$/i.test(quantity) ? '1' : quantity;
    const line: ParsedLine = { ...parseIngredientLine(`${q} ${unit} ${name}`.trim()), notes: 'heard in the video' };
    const id = `${normalizeName(line.displayName)}|${line.unit}`;
    if (!line.displayName || seen.has(id)) return;
    seen.add(id);
    result.ingredients.push(line);
  };

  for (const sentence of sentences) {
    const found: string[] = [];
    for (const m of sentence.matchAll(MEASURED)) {
      const [whole, quantity, unit, name] = m;
      if (/^an?$/i.test(quantity) && unit.length < 3) continue; // "a g…" is not an amount
      found.push(whole);
      addIngredient(quantity, canonicalUnit(unit), name);
    }
    for (const m of sentence.matchAll(COUNTED)) {
      if (!found.some((f) => f.includes(m[1]))) addIngredient(m[1], '', m[2]);
    }

    const stripped = sentence.replace(FILLER, '');
    const listing = /\b(?:ingredients?|you(?:'ll| will)? need|what you need)\b/i.test(sentence);
    if (!listing && VERB.test(stripped) && stripped.split(' ').length >= 3) result.instructions.push(capital(stripped));

    if (!result.name) {
      const title = /\b(?:making|make|cooking|cook|recipe for|show you how to (?:make|cook))\s+(?:(?:a|an|some|my|this|our|the)\s+)?([a-z][a-z'’ -]{2,40}?)(?=[.,!?]|\s+(?:today|with|that|which|and|for|in|on|at|from|using)\b|$)/i.exec(sentence);
      if (title && !VERB.test(title[1]) && !/^(?:it|this|that|sure|you)\b/i.test(title[1])) result.name = title[1].replace(/\b\w/g, (c) => c.toUpperCase());
    }
    const serves = /\b(?:serves|makes|feeds|for)\s+(\d+)\s*(?:people|servings|portions|persons)?\b/i.exec(sentence);
    if (serves && /people|servings|portions|persons|serves|feeds/i.test(sentence)) result.portions = Number(serves[1]);
  }
  return result;
}

/** On-screen text and a caption are trusted first; what was heard fills the gaps and adds what is missing. */
export function combineRecipes(main: ParsedRecipe, spoken: ParsedRecipe): ParsedRecipe {
  const have = new Set(main.ingredients.map((l) => normalizeName(l.displayName)));
  const extra = spoken.ingredients.filter((l) => {
    const name = normalizeName(l.displayName);
    // "egg" and "eggs", or "chilli" and "chili", are the same ingredient.
    return ![...have].some((h) => h === name || h.includes(name) || name.includes(h) || (Math.min(h.length, name.length) >= 5 && distance(h, name) <= 1));
  });
  return {
    ...main,
    name: main.name || spoken.name,
    portions: main.portions ?? spoken.portions,
    ingredients: [...main.ingredients, ...extra],
    instructions: main.instructions.length >= 2 ? main.instructions : spoken.instructions,
  };
}
