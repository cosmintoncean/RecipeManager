import type { Recipe } from '../../domain/types.ts';
import { Icon } from './kit.tsx';

export function RecipeImage({ recipe, className }: { recipe: Recipe; className: string }) {
  return recipe.image ? (
    <img src={recipe.image} alt="" className={`object-cover ${className}`} />
  ) : (
    <div className={`flex items-center justify-center bg-accent-soft text-accent ${className}`}>
      <Icon name="pot" size={28} />
    </div>
  );
}

export function totalTime(recipe: Recipe): number | null {
  return recipe.prepTime === null && recipe.cookTime === null ? null : (recipe.prepTime ?? 0) + (recipe.cookTime ?? 0);
}
