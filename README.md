# Recipe Manager

A local-first Windows desktop app for keeping recipes and turning several of them into one shopping list.
Built with Tauri 2, React, TypeScript, Tailwind CSS and SQLite. No account, no network.

## Install

Run `release/Recipe Manager_1.3.0_x64-setup.exe`. The installer is not code-signed, so Windows
SmartScreen may warn you: choose **More info → Run anyway**.

Your data is stored in `%APPDATA%\com.recipemanager.desktop\recipes.db` (the exact folder is shown under
Settings). Installing a newer version over an old one keeps it.

## Develop

Needs Node 22.13 or newer, Rust, and the Visual Studio C++ build tools.

    npm install
    npm run app          # run with live reload
    npm test             # calculation and storage tests
    npm run installer    # build the installer (src-tauri/target/release/bundle/nsis)

Set `RECIPE_MANAGER_DATA_DIR` to use a different data folder, for example while testing.

## Layout

    src/domain   scaling, units, aggregation, matching, import/export. Pure TypeScript, no UI or database.
    src/data     SQLite schema, migrations and queries, written against a two-method `Db` interface.
    src/ui       React screens.
    src-tauri    SQLite bridge and file dialogs.
    tests        run the domain and data layers against an in-memory SQLite.

## Ingredients from a photo

In the recipe editor, **Read from photo** takes a picture (or a pasted screenshot), recognises the text with the
OCR built into Windows and lets you correct it before the ingredients are added. It runs offline. Printed text
works much better than handwriting, unit words are understood in English only, and the picture is not kept.

## Calculation rules

- Ingredients are the same when their names match ignoring case and spacing, or through an alias.
  Look-alikes such as "Carrot" and "Carrots" are only suggested for merging.
- Weight adds to weight, volume to volume. Each count unit (piece, clove, custom…) adds only to itself.
- Weight and volume combine only when the ingredient has its own density (grams per ml).
- tsp = 5 ml, tbsp = 15 ml, cup = 240 ml (metric kitchen sizes).
- "To taste" is listed separately.
- A saved list keeps a copy of its recipes. Editing or deleting a recipe does not change it until you choose
  "Use the new version" in the planner. "Recalculate" applies current aliases, merges and densities.

## Not included

- **Automatic updates.** These need a place to publish releases and a signing key. Tauri's updater plugin
  can be added once you have both. Until then, update by running a newer installer.
- **macOS builds.** Nothing is Windows-specific in the code, but it has not been built or tried on a Mac.
- **Database changes:** append a new entry to `MIGRATIONS` in `src/data/schema.ts`; never edit a released one.
