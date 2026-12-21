# Contributing

## Requirements

- Node 22.13 or newer
- Rust and the Visual Studio C++ build tools
- CMake and libclang (set `LIBCLANG_PATH` to the folder holding `libclang.dll`), because the speech engine
  (whisper.cpp) is compiled from source

## Commands

    npm install
    npm run app          # run with live reload
    npm test             # calculation and storage tests
    npm run installer    # build the installer (src-tauri/target/release/bundle/nsis)

Set `RECIPE_MANAGER_DATA_DIR` to use a different data folder, for example while testing.

## Layout

    src/domain   scaling, units, aggregation, matching, import and export. Pure TypeScript, no UI or database.
    src/data     SQLite schema, migrations and queries, written against a two-method `Db` interface.
    src/ui       React screens.
    src-tauri    native side: SQLite bridge, file dialogs, text and speech recognition, updater.
    tests        run the domain and data layers against an in-memory SQLite.

Calculation logic belongs in `src/domain`, with tests, never in the screens.

## Database changes

Append a new entry to `MIGRATIONS` in `src/data/schema.ts`. Never edit a released one: installed copies have already
run it. Add a test that upgrades an older database.

## Pull requests

Keep changes focused, run `npm test` and `npx tsc --noEmit`, and describe what you tried in the app.
