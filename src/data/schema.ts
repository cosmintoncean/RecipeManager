import { type Db, type Statement, stmt } from './db.ts';
import { INGREDIENT_CATEGORIES } from '../domain/categoryGuess.ts';

const RECIPE_CATEGORIES = ['Breakfast', 'Lunch', 'Dinner', 'Dessert', 'Snack', 'Soup', 'Salad', 'Side', 'Drink'];

/** One entry per schema version. Never edit a released entry; append a new one. */
const MIGRATIONS: string[][] = [
  [
    `CREATE TABLE category (id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL CHECK (type IN ('recipe','ingredient')),
       sort_order INTEGER NOT NULL DEFAULT 0, UNIQUE (type, name))`,
    `CREATE TABLE ingredient (id TEXT PRIMARY KEY, canonical_name TEXT NOT NULL, normalized_name TEXT NOT NULL UNIQUE,
       category_id TEXT REFERENCES category(id) ON DELETE SET NULL, preferred_unit TEXT,
       density_g_per_ml REAL CHECK (density_g_per_ml IS NULL OR density_g_per_ml > 0), notes TEXT NOT NULL DEFAULT '')`,
    `CREATE TABLE ingredient_alias (id TEXT PRIMARY KEY, ingredient_id TEXT NOT NULL REFERENCES ingredient(id) ON DELETE CASCADE,
       alias TEXT NOT NULL, normalized_alias TEXT NOT NULL UNIQUE)`,
    `CREATE TABLE ingredient_distinct (a_id TEXT NOT NULL REFERENCES ingredient(id) ON DELETE CASCADE,
       b_id TEXT NOT NULL REFERENCES ingredient(id) ON DELETE CASCADE, PRIMARY KEY (a_id, b_id))`,
    `CREATE TABLE recipe (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', image TEXT,
       category_id TEXT REFERENCES category(id) ON DELETE SET NULL, default_portions REAL NOT NULL CHECK (default_portions > 0),
       prep_time INTEGER, cook_time INTEGER, difficulty TEXT NOT NULL DEFAULT '', instructions TEXT NOT NULL DEFAULT '[]',
       notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_used_at TEXT)`,
    `CREATE TABLE recipe_tag (recipe_id TEXT NOT NULL REFERENCES recipe(id) ON DELETE CASCADE, tag TEXT NOT NULL,
       PRIMARY KEY (recipe_id, tag))`,
    `CREATE TABLE recipe_ingredient (id TEXT PRIMARY KEY, recipe_id TEXT NOT NULL REFERENCES recipe(id) ON DELETE CASCADE,
       ingredient_id TEXT REFERENCES ingredient(id) ON DELETE SET NULL, display_name TEXT NOT NULL, quantity REAL,
       unit TEXT NOT NULL DEFAULT '', preparation TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
       sort_order INTEGER NOT NULL)`,
    `CREATE INDEX recipe_ingredient_recipe ON recipe_ingredient(recipe_id)`,
    `CREATE TABLE planning_session (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    // No foreign key on recipe_id: the snapshot must outlive the recipe.
    `CREATE TABLE planning_recipe (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES planning_session(id) ON DELETE CASCADE,
       recipe_id TEXT, recipe_name_snapshot TEXT NOT NULL, original_portions REAL NOT NULL, target_portions REAL NOT NULL,
       multiplier REAL NOT NULL CHECK (multiplier > 0), recipe_snapshot TEXT NOT NULL, sort_order INTEGER NOT NULL)`,
    `CREATE TABLE shopping_list_item (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES planning_session(id) ON DELETE CASCADE,
       ingredient_id TEXT, display_name TEXT NOT NULL, quantity REAL, unit TEXT NOT NULL DEFAULT '', category_id TEXT,
       purchased INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '', source_recipes TEXT NOT NULL DEFAULT '[]',
       manual INTEGER NOT NULL DEFAULT 0, removed INTEGER NOT NULL DEFAULT 0, item_key TEXT NOT NULL,
       generated_quantity REAL, generated_unit TEXT NOT NULL DEFAULT '')`,
    `CREATE INDEX shopping_item_session ON shopping_list_item(session_id)`,
    `CREATE TABLE app_setting (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  ],
  // 2: where a recipe came from, such as a link to a reel.
  [`ALTER TABLE recipe ADD COLUMN source_url TEXT NOT NULL DEFAULT ''`],
];

function seed(): Statement[] {
  const insert = (type: string, names: string[]) =>
    names.map((name, i) =>
      stmt('INSERT INTO category (id, name, type, sort_order) VALUES (?, ?, ?, ?)', `${type}:${name}`, name, type, i),
    );
  return [...insert('recipe', RECIPE_CATEGORIES), ...insert('ingredient', INGREDIENT_CATEGORIES)];
}

export async function migrate(db: Db): Promise<void> {
  const [row] = await db.all<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current > MIGRATIONS.length) {
    throw new Error('This data was saved by a newer version of Recipe Manager. Install the newer version to open it.');
  }
  for (let v = current; v < MIGRATIONS.length; v++) {
    await db.batch([
      ...MIGRATIONS[v].map((sql) => stmt(sql)),
      ...(v === 0 ? seed() : []),
      stmt(`PRAGMA user_version = ${v + 1}`),
    ]);
  }
}
