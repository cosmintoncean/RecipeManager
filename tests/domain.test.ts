import { describe, expect, it } from 'vitest';
import { aggregate, type SourcedLine } from '../src/domain/aggregation.ts';
import { multiplierFor, scaleLines } from '../src/domain/scaling.ts';
import { generateShoppingList } from '../src/domain/shopping.ts';
import { formatQuantity, parseQuantity } from '../src/domain/format.ts';
import { resolveIngredient, suggestDuplicates, pairKey } from '../src/domain/matching.ts';
import { parseIngredientLine, parseRecipeText } from '../src/domain/importText.ts';
import { combineRecipes, numberWordsToDigits, parseSpoken } from '../src/domain/spoken.ts';
import { framesDiffer, mergeFrameLines } from '../src/domain/frames.ts';
import { cleanLink } from '../src/domain/links.ts';
import { arrangeOcrLines } from '../src/domain/ocrText.ts';
import { toCsv } from '../src/domain/exportList.ts';
import { guessCategory } from '../src/domain/categoryGuess.ts';
import type { PlanningRecipe } from '../src/domain/types.ts';

const line = (name: string, quantity: number | null, unit: string, extra: Partial<SourcedLine> = {}): SourcedLine => ({
  ingredientId: null, name, quantity, unit, categoryId: null, preferredUnit: null, densityGPerMl: null, source: 'r', ...extra,
});
const rows = (lines: SourcedLine[]) => aggregate(lines).map((r) => [r.name, r.quantity, r.unit]);

const planned = (name: string, portions: number, multiplier: number, lines: SourcedLine[]): PlanningRecipe => ({
  id: name, recipeId: name, multiplier, snapshot: { recipeId: name, name, portions, lines },
});

describe('scaling', () => {
  const base = [line('Flour', 250, 'g'), line('Eggs', 2, 'piece'), line('Milk', 100, 'ml')];

  it('scales from 2 to 4 portions without touching the original', () => {
    expect(scaleLines(base, multiplierFor(2, 4)).map((l) => l.quantity)).toEqual([500, 4, 200]);
    expect(base.map((l) => l.quantity)).toEqual([250, 2, 100]);
  });
  it('scales by 1.5x', () => {
    expect(scaleLines(base, 1.5).map((l) => l.quantity)).toEqual([375, 3, 150]);
  });
  it('handles fractional quantities', () => {
    expect(scaleLines([line('Sugar', 0.75, 'cup')], 1 / 3)[0].quantity).toBe(0.25);
    expect(formatQuantity(1.5, 'tbsp')).toBe('1½ tbsp');
    expect(parseQuantity('1 1/2')).toBe(1.5);
    expect(parseQuantity('¾')).toBe(0.75);
    expect(parseQuantity('1,5')).toBe(1.5);
    expect(parseQuantity('abc')).toBeNull();
    expect(rows([line('Oil', 1 / 3, 'cup'), line('Oil', 2 / 3, 'cup')])).toEqual([['Oil', 1, 'cup']]);
  });
  it('rejects a zero multiplier', () => {
    expect(() => scaleLines(base, 0)).toThrow();
  });
});

describe('aggregation', () => {
  it('adds grams, ignoring case and stray spaces', () => {
    expect(rows([line('Flour', 500, 'g'), line('  flour ', 250, 'grams')])).toEqual([['Flour', 750, 'g']]);
  });
  it('adds millilitres', () => {
    expect(rows([line('Milk', 200, 'ml'), line('Milk', 300, 'ml')])).toEqual([['Milk', 500, 'ml']]);
  });
  it('adds tablespoons', () => {
    expect(rows([line('Oil', 2, 'tbsp'), line('Oil', 3, 'tablespoons')])).toEqual([['Oil', 5, 'tbsp']]);
  });
  it('combines spoon sizes', () => {
    expect(rows([line('Oil', 1, 'tbsp'), line('Oil', 1, 'tsp')])).toEqual([['Oil', 4, 'tsp']]);
  });
  it('converts between kg and g', () => {
    expect(rows([line('Flour', 1, 'kg'), line('Flour', 500, 'g')])).toEqual([['Flour', 1.5, 'kg']]);
    expect(aggregate([line('Flour', 1, 'kg'), line('Flour', 500, 'g')], { promoteLargeUnits: false })[0]).toMatchObject({ quantity: 1500, unit: 'g' });
  });
  it('keeps incompatible units apart', () => {
    expect(rows([line('Garlic', 2, 'clove'), line('Garlic', 10, 'g'), line('Garlic', 1, 'piece')])).toHaveLength(3);
  });
  it('never turns volume into weight without a density', () => {
    expect(rows([line('Flour', 100, 'g'), line('Flour', 2, 'tbsp')])).toEqual([['Flour', 100, 'g'], ['Flour', 2, 'tbsp']]);
  });
  it('uses a density only when the ingredient has one', () => {
    const flour = { densityGPerMl: 0.5 };
    expect(rows([line('Flour', 100, 'g', flour), line('Flour', 2, 'tbsp', flour)])).toEqual([['Flour', 115, 'g']]);
  });
  it('keeps "to taste" separate from measured amounts', () => {
    expect(rows([line('Salt', 1, 'tsp'), line('Salt', null, 'to taste')])).toHaveLength(2);
  });
  it('joins different spellings that share an ingredient id', () => {
    expect(rows([line('Tomato', 2, 'piece', { ingredientId: 't' }), line('Tomatoes', 3, 'piece', { ingredientId: 't' })]))
      .toEqual([['Tomato', 5, 'piece']]);
  });
  it('produces the expected list for the three example recipes', () => {
    const list = generateShoppingList([
      planned('Chicken Alfredo', 2, 1, [line('Chicken', 300, 'g'), line('Pasta', 200, 'g'), line('Cream', 200, 'ml'), line('Parmesan', 50, 'g')]),
      planned('Chicken Soup', 4, 1, [line('Chicken', 400, 'g'), line('Carrots', 200, 'g'), line('Onions', 150, 'g'), line('Olive oil', 2, 'tbsp')]),
      planned('Pasta Bake', 3, 1, [line('Pasta', 250, 'g'), line('Parmesan', 100, 'g'), line('Cream', 150, 'ml')]),
    ]);
    expect(list.map((i) => [i.name, i.quantity, i.unit])).toEqual([
      ['Carrots', 200, 'g'], ['Chicken', 700, 'g'], ['Cream', 350, 'ml'], ['Olive oil', 2, 'tbsp'],
      ['Onions', 150, 'g'], ['Parmesan', 150, 'g'], ['Pasta', 450, 'g'],
    ]);
  });
});

describe('recalculating a list', () => {
  const soup = (multiplier: number) => [planned('Soup', 2, multiplier, [line('Carrot', 100, 'g'), line('Salt', 1, 'tsp')])];

  it('keeps ticks, notes, manual items and removals', () => {
    const first = generateShoppingList(soup(1));
    first[0] = { ...first[0], purchased: true, notes: 'organic' };
    first[1] = { ...first[1], removed: true };
    const manual = { ...first[0], id: 'm', key: 'manual:m', name: 'Napkins', manual: true };
    const again = generateShoppingList(soup(1), [...first, manual]);
    expect(again[0]).toMatchObject({ purchased: true, notes: 'organic' });
    expect(again[1].removed).toBe(true);
    expect(again.map((i) => i.name)).toContain('Napkins');
  });
  it('unticks an item when the plan needs more of it', () => {
    const first = generateShoppingList(soup(1)).map((i) => ({ ...i, purchased: true }));
    expect(generateShoppingList(soup(2), first)[0]).toMatchObject({ quantity: 200, purchased: false });
  });
  it('keeps an edited quantity until the calculation changes', () => {
    const first = generateShoppingList(soup(1));
    first[0] = { ...first[0], quantity: 500 };
    expect(generateShoppingList(soup(1), first)[0].quantity).toBe(500);
    expect(generateShoppingList(soup(3), first)[0].quantity).toBe(300);
  });
});

describe('matching', () => {
  const make = (id: string, canonicalName: string, aliases: string[] = []) => ({
    id, canonicalName, aliases, categoryId: null, preferredUnit: null, densityGPerMl: null, notes: '',
  });
  const dictionary = [make('1', 'Tomato', ['Roma tomato']), make('2', 'Tomatoes'), make('3', 'Fresh tomato'), make('4', 'Tomato paste')];

  it('resolves names and aliases exactly', () => {
    expect(resolveIngredient(' ROMA  tomato', dictionary)?.id).toBe('1');
    expect(resolveIngredient('tomato soup', dictionary)).toBeNull();
  });
  it('only suggests lookalikes, and respects "different"', () => {
    expect(suggestDuplicates(dictionary, new Set())).toHaveLength(3);
    expect(suggestDuplicates(dictionary, new Set([pairKey('1', '2')]))).toHaveLength(2);
  });
});

describe('import and export', () => {
  it('reads a pasted recipe', () => {
    const parsed = parseRecipeText('Pancakes\nServes 4\nIngredients\n- 250 g flour\n- 2 eggs\n- 1 1/2 cups milk, warmed\n- salt to taste\nMethod\n1. Mix.\n2. Fry.');
    expect(parsed.name).toBe('Pancakes');
    expect(parsed.portions).toBe(4);
    expect(parsed.ingredients.map((i) => [i.quantity, i.unit, i.displayName])).toEqual([
      [250, 'g', 'flour'], [2, 'piece', 'eggs'], [1.5, 'cup', 'milk'], [null, 'to taste', 'salt'],
    ]);
    expect(parsed.instructions).toEqual(['Mix.', 'Fry.']);
  });
  it('reads amounts written after the name', () => {
    expect(['Flour 250 g', 'Olive oil ..... 2 tbsp', 'Milk: 1 1/2 cups', 'Vitamin B 12'].map(parseIngredientLine).map((i) => [i.displayName, i.quantity, i.unit])).toEqual([
      ['Flour', 250, 'g'], ['Olive oil', 2, 'tbsp'], ['Milk', 1.5, 'cup'], ['Vitamin B 12', null, ''],
    ]);
  });
  it('rebuilds ingredient lines from a photographed table', () => {
    const at = (text: string, x: number, y: number) => ({ text, x, y, width: 80, height: 20 });
    expect(arrangeOcrLines([at('Flour', 200, 12), at('25O g', 10, 10), at('• 2 eggs', 10, 50), at('Milk', 10, 90), at('200 ml', 300, 93)]))
      .toEqual(['250 g Flour', '2 eggs', 'Milk 200 ml']);
    expect(arrangeOcrLines([at('2 eggs', 10, 10), at('1 onion', 300, 11)])).toEqual(['2 eggs', '1 onion']);
  });
  it('escapes CSV cells', () => {
    const [item] = generateShoppingList([planned('r', 1, 1, [line('=SUM(A1), "x"', 1, 'g')])]);
    expect(toCsv([item], [])).toContain('"\'=SUM(A1), ""x""",1,g,Other,no,');
  });
  it('guesses store categories', () => {
    expect(['Chicken stock', 'Black pepper', 'Bell pepper', 'Eggs', 'Eggplant', 'Frozen peas'].map(guessCategory)).toEqual(
      ['Pantry', 'Spices & Seasonings', 'Vegetables & Fruits', 'Dairy & Eggs', 'Vegetables & Fruits', 'Frozen']);
  });
});

describe('captions and links', () => {
it('reads a social media caption with emoji, hashtags and chatter', () => {
  const r = parseRecipeText(`Creamy Garlic Pasta 🍝🔥 #pasta #dinner
Save this for later!
Serves 2 | Prep 5 mins
🛒 Ingredients:
• 200g spaghetti
• 2-3 cloves garlic, minced
• a pinch of chilli flakes
For the sauce:
• 100 ml cream
• salt to taste
👩‍🍳 Method
1️⃣ Boil the pasta.
2️⃣ Fry the garlic, add cream and toss.
Follow for more 🙌
https://www.instagram.com/reel/abc123/?igsh=xyz`);
  expect(r.name).toEqual('Creamy Garlic Pasta');
  expect(r.portions).toEqual(2);
  expect(r.prepTime).toEqual(5);
  expect(r.sourceUrl).toEqual('https://www.instagram.com/reel/abc123/');
  expect(r.ingredients.map((i) => [i.quantity, i.unit, i.displayName]).slice(0, 3)).toEqual([[200, 'g', 'spaghetti'], [2, 'clove', 'garlic'], [1, 'pinch', 'chilli flakes']]);
  expect(r.ingredients[1].preparation).toEqual('up to 3, minced');
  expect(r.ingredients.length).toEqual(5);
  expect(r.instructions).toEqual(['Boil the pasta.', 'Fry the garlic, add cream and toss.']);
});

it('reads a caption without headings', () => {
  const r = parseRecipeText(`Banana pancakes
My favourite lazy breakfast, you have to try it.
2 bananas
2 eggs
50 g oats
Cinnamon
Mash the bananas and mix in the eggs.
Fry small pancakes in a hot pan until golden
on both sides.`);
  expect(r.name).toEqual('Banana pancakes');
  expect(r.description).toEqual('My favourite lazy breakfast, you have to try it.');
  expect(r.ingredients.map((i) => i.displayName)).toEqual(['bananas', 'eggs', 'oats', 'Cinnamon']);
  expect(r.instructions).toEqual(['Mash the bananas and mix in the eggs.', 'Fry small pancakes in a hot pan until golden on both sides.']);
});

it('reads ingredients written on one line and leaves a nameless list unnamed', () => {
  const r = parseRecipeText('Omelette\nIngredients: 3 eggs, 20 g butter, 30 g cheese');
  expect(r.ingredients.map((i) => i.displayName)).toEqual(['eggs', 'butter', 'cheese']);
  expect(parseRecipeText('200 g flour\n2 eggs').name).toEqual('');
});

it('only keeps ordinary web links', () => {
  expect(cleanLink('instagram.com/reel/a?utm_source=x')).toEqual('https://instagram.com/reel/a');
  expect(cleanLink('javascript:alert(1)')).toEqual('');
  expect(cleanLink('file:///C:/Windows/notepad.exe')).toEqual('');
  expect(cleanLink('not a link')).toEqual('');
});
});

describe('screen recordings', () => {
  it('keeps each on-screen line once, preferring the fuller reading', () => {
    expect(mergeFrameLines([
      ['Ingredients', '2 egg'],
      ['Ingredients', '2 eggs', '1 tbsp oil'],
      ['2 eggs', '2 tbsp oil', '1 tbsp oi'],
    ])).toEqual(['Ingredients', '2 eggs', '1 tbsp oil', '2 tbsp oil']);
  });
  it('tells a changed picture from a still one', () => {
    expect(framesDiffer(new Uint8Array([10, 10, 10]), new Uint8Array([11, 10, 10]))).toBe(false);
    expect(framesDiffer(new Uint8Array([10, 10, 10]), new Uint8Array([90, 10, 10]))).toBe(true);
  });
  it('turns spoken numbers into digits', () => {
    expect(numberWordsToDigits('two and a half cups, half a teaspoon, twenty five grams, a quarter cup')).toBe('2.5 cups, 0.5 teaspoon, 25 grams, 0.25 cup');
  });
  it('reads a spoken recipe', () => {
    const r = parseSpoken(`Hi everyone, today we're making creamy garlic pasta. You'll need 200 grams of spaghetti, two cloves of garlic, half a cup of cream and a pinch of chilli flakes. First, boil the pasta in salted water for 10 minutes. Then add the garlic and the cream to a pan. Crack 2 eggs into a bowl. Season with salt and serve. Thanks for watching!`);
    expect(r.name).toBe('Creamy Garlic Pasta');
    expect(r.ingredients.map((i) => [i.quantity, i.unit, i.displayName])).toEqual([
      [200, 'g', 'spaghetti'], [2, 'clove', 'garlic'], [0.5, 'cup', 'cream'], [1, 'pinch', 'chilli flakes'], [2, 'piece', 'eggs'],
    ]);
    expect(r.instructions).toEqual(['Boil the pasta in salted water for 10 minutes.', 'Add the garlic and the cream to a pan.', 'Crack 2 eggs into a bowl.', 'Season with salt and serve.']);
  });
  it('adds heard ingredients that the screen text missed, and prefers the screen steps', () => {
    const screen = parseRecipeText('Pasta\nIngredients\n200 g spaghetti\nMethod\n1. Boil.\n2. Mix.');
    const heard = parseSpoken('Add 200 grams of spaghetti and 3 tbsp of olive oil. Boil it. Mix it well.');
    const both = combineRecipes(screen, heard);
    expect(both.ingredients.map((i) => i.displayName)).toEqual(['spaghetti', 'olive oil']);
    expect(both.ingredients[1].notes).toBe('heard in the video');
    expect(both.instructions).toEqual(['Boil.', 'Mix.']);
  });
  it('does not repeat an ingredient the speech spelled differently', () => {
    const both = combineRecipes(parseRecipeText('Pasta\n1 pinch chilli flakes'), parseSpoken('Add a pinch of chili flakes.'));
    expect(both.ingredients.map((i) => i.displayName)).toEqual(['chilli flakes']);
  });
});
