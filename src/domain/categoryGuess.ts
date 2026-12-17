import { normalizeName } from './normalize.ts';

export const INGREDIENT_CATEGORIES = [
  'Vegetables & Fruits', 'Meat & Fish', 'Dairy & Eggs', 'Bakery', 'Pantry', 'Spices & Seasonings', 'Frozen', 'Other',
];

// Order matters: "chicken stock" is pantry, "black pepper" is a spice, "frozen peas" is frozen.
const RULES: [string, string][] = [
  ['Frozen', 'frozen|ice cream'],
  ['Pantry', 'stock|broth|sauce|paste|oil\\b|vinegar|flour|sugar|pasta|spaghetti|penne|rice\\b|noodle|beans?\\b|lentil|chickpea|canned|tinned|honey|syrup|oats?\\b|yeast|baking|cocoa|chocolate|nuts?\\b|almond|coconut milk'],
  ['Spices & Seasonings', 'salt|black pepper|white pepper|peppercorn|paprika|cumin|cinnamon|nutmeg|oregano|thyme|rosemary|turmeric|curry powder|chil+i (powder|flake)|vanilla|bay lea|seasoning|dried'],
  ['Meat & Fish', 'chicken|beef|pork|lamb|turkey|bacon|ham\\b|sausage|mince|fish|salmon|tuna|cod\\b|shrimp|prawn'],
  ['Dairy & Eggs', 'milk|cream|cheese|parmesan|mozzarella|cheddar|butter\\b|yogh?urt|eggs?\\b|mascarpone|ricotta|feta'],
  ['Bakery', 'bread|bun|baguette|tortilla|wrap|croissant|pastry|dough|pita'],
  ['Vegetables & Fruits', 'tomato|onion|garlic|carrot|potato|pepper|lettuce|spinach|broccoli|cucumber|zucchini|courgette|aubergine|eggplant|mushroom|celery|leek|cabbage|peas?\\b|corn|apple|banana|lemon|lime|orange|berr|strawberr|parsley|basil|coriander|cilantro|dill|mint|ginger|avocado|pumpkin|squash'],
];

export function guessCategory(name: string): string {
  const n = normalizeName(name);
  for (const [category, pattern] of RULES) {
    if (new RegExp(`\\b(${pattern})`).test(n)) return category;
  }
  return 'Other';
}
