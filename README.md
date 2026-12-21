# Recipe Manager

A local-first Windows desktop app for keeping recipes and turning several of them into one shopping list.

No account, no cloud storage, and no internet connection needed for everyday use. Optional update checks connect to GitHub.

![Recipes](docs/screenshots/recipes.png)

## Features

- **Recipes.** Create, edit, duplicate and delete recipes, with ingredients, ordered steps, notes, times, difficulty, tags,
  categories and a cover image. Search, filter and sort. Keep a link to where a recipe came from.
- **Scaling.** Change the number of portions or multiply a recipe. The original is never modified.
- **Meal planner and shopping lists.** Pick recipes and portions, and get one combined list. Quantities are added with
  safe unit conversion, ingredients are matched through aliases, and the list can be ticked off, extended by hand and
  exported to the clipboard, TXT, CSV or print/PDF. Saved lists keep a snapshot of their recipes.
- **Ingredients from a photo.** Read an ingredient list from a picture or pasted screenshot with the OCR built into Windows.
- **Import from social media.** Paste a caption, add screenshots, or add a screen recording of a reel. The app builds a draft
  recipe for you to check before saving.
- **Backup and sharing.** Back up everything to one file, or export and import recipes as JSON.
- Light and dark themes.

| | |
|---|---|
| ![Recipe with scaling](docs/screenshots/recipe.png) | ![Meal planner](docs/screenshots/planner.png) |
| ![Shopping list](docs/screenshots/shopping-list.png) | |

## Download and installation

1. Open the [latest release](https://github.com/cosmintoncean/RecipeManager/releases/latest) and download
   `RecipeManager_<version>_x64-setup.exe`.
2. Run it. The installer is not code-signed, so Windows SmartScreen (or some antivirus programs) may warn about it:
   choose **More info → Run anyway**.
3. Installing a newer version over an old one keeps your recipes.

Requires 64-bit Windows 10 or 11.

### Updates

Recipe Manager checks for new versions when it starts and installs them automatically. Updates are cryptographically
verified before installation, and your data is backed up before an update is applied. You can switch update checks and
automatic installation off, or check by hand, under **Settings → Updates**.

## Privacy and data storage

Everything is stored on your computer in a SQLite database at `%APPDATA%\com.recipemanager.desktop\recipes.db`
(the exact folder is shown under **Settings → About**). Your recipes are never uploaded anywhere.

The app uses the network only to:

- check GitHub for a new version, when it starts and every 12 hours while it runs (can be switched off);
- download the optional speech model, only when you click the button for it;
- open a recipe's source link in your browser, only when you click **Open source**.

## Backup and restore

Under **Settings** you can **Back up everything** to one file (recipes, images, ingredients, lists and settings) and
restore it later, on this or another computer. **Export recipes (JSON)** shares recipes without the rest. Before a
restore or an update, the app also saves a safety copy in its data folder.

## Importing recipes

**Recipes → Import** takes a pasted caption, screenshots (several at once), a screen recording, or any mix, and fills in a
draft recipe. Headings such as "Ingredients" and "Method" help but are not required; emoji, hashtags and "follow for more"
lines are ignored. You review and correct everything before it is saved.

A **screen recording** (MP4, up to 20 minutes) is read two ways: text that appears on screen is recognised frame by frame,
and speech is written down on your computer with [whisper.cpp](https://github.com/ggml-org/whisper.cpp). Speech needs a
one-time download of a 488 MB model (`ggml-small.bin` from Hugging Face), checked against a fixed checksum. Reading speech
takes about as long as the video.

**Read from photo**, in the recipe editor, does the same for a photo of an ingredient list.

## How quantities are combined

- Ingredients are the same when their names match ignoring case and spacing, or through an alias.
  Look-alikes such as "Carrot" and "Carrots" are only suggested for merging.
- Weight adds to weight, volume to volume. Each count unit (piece, clove, custom…) adds only to itself.
- Weight and volume combine only when the ingredient has its own density (grams per ml).
- tsp = 5 ml, tbsp = 15 ml, cup = 240 ml (metric kitchen sizes).
- "To taste" is listed separately.
- A saved list keeps a copy of its recipes. Editing or deleting a recipe does not change it until you choose
  "Use the new version" in the planner. "Recalculate" applies current aliases, merges and densities.

## Limitations

- **Windows only.** Nothing in the code is Windows-specific apart from OCR, but macOS and Linux builds have not been tried.
- **Unsigned installer.** Expect a SmartScreen warning, and possibly an antivirus false alarm on a new release.
- **Text recognition.** Printed text works much better than handwriting. Unit words are understood in English only.
- **Speech.** English by default (automatic language detection is less accurate). Amounts and steps found in speech are a
  rough draft, and ingredients that only came from speech are marked "heard in the video". Very old PCs without
  modern CPU instructions may not run speech recognition.
- **Videos.** Only formats Windows can play work; iPhone HEVC recordings may be refused. Nothing is downloaded from a link.
- **Reordering.** Ingredients and steps are moved with up and down buttons, not drag and drop.
- **No sync.** Data lives on one computer; use backup and restore to move it.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md).
