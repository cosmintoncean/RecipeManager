import type { Recipe } from './types.ts';
import { unitFamily } from './units.ts';

export function validateRecipe(recipe: Recipe): string[] {
  const errors: string[] = [];
  if (!recipe.name.trim()) errors.push('Give the recipe a name.');
  if (!(recipe.defaultPortions > 0)) errors.push('Portions must be greater than zero.');
  for (const t of [recipe.prepTime, recipe.cookTime]) {
    if (t !== null && !(t >= 0)) errors.push('Times cannot be negative.');
  }
  recipe.ingredients.forEach((line, i) => {
    if (!line.displayName.trim()) {
      if (line.quantity !== null) errors.push(`Ingredient ${i + 1} has a quantity but no name.`);
      return;
    }
    if (line.quantity !== null && !(line.quantity > 0) && unitFamily(line.unit) !== 'taste') {
      errors.push(`${line.displayName}: quantity must be greater than zero.`);
    }
  });
  return errors;
}
