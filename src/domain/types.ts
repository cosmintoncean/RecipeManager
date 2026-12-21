export interface Category {
  id: string;
  name: string;
  type: 'recipe' | 'ingredient';
  sortOrder: number;
}

export interface Ingredient {
  id: string;
  canonicalName: string;
  categoryId: string | null;
  preferredUnit: string | null;
  densityGPerMl: number | null;
  notes: string;
  aliases: string[];
}

export interface RecipeIngredient {
  id: string;
  ingredientId: string | null;
  displayName: string;
  quantity: number | null;
  unit: string;
  preparation: string;
  notes: string;
}

export type Difficulty = '' | 'Easy' | 'Medium' | 'Hard';

export interface Recipe {
  id: string;
  name: string;
  description: string;
  image: string | null;
  categoryId: string | null;
  defaultPortions: number;
  prepTime: number | null;
  cookTime: number | null;
  difficulty: Difficulty;
  instructions: string[];
  notes: string;
  sourceUrl: string;
  tags: string[];
  ingredients: RecipeIngredient[];
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
}

/** Everything the calculation needs about one ingredient line, frozen at planning time. */
export interface SnapshotLine {
  ingredientId: string | null;
  name: string;
  quantity: number | null;
  unit: string;
  categoryId: string | null;
  preferredUnit: string | null;
  densityGPerMl: number | null;
}

export interface RecipeSnapshot {
  recipeId: string | null;
  name: string;
  portions: number;
  lines: SnapshotLine[];
}

export interface PlanningRecipe {
  id: string;
  recipeId: string | null;
  snapshot: RecipeSnapshot;
  multiplier: number;
}

export interface ShoppingItem {
  id: string;
  ingredientId: string | null;
  name: string;
  quantity: number | null;
  unit: string;
  categoryId: string | null;
  purchased: boolean;
  notes: string;
  sourceRecipes: string[];
  /** Added by hand; recalculation never touches it. */
  manual: boolean;
  /** Removed by the user; kept so recalculation does not bring it back. */
  removed: boolean;
  /** Identifies the generated row across recalculations. */
  key: string;
  /** What the calculation produced, so manual edits can be told apart. */
  generatedQuantity: number | null;
  generatedUnit: string;
}

export interface PlanningSession {
  id: string;
  name: string;
  recipes: PlanningRecipe[];
  items: ShoppingItem[];
  createdAt: string;
  updatedAt: string;
}
