// Writes latest.json, the file installed copies of the app read to learn about a new version.
// Usage: node scripts/make-update-manifest.mjs <installer.exe> <download-url> [notes] > latest.json
import { readFileSync } from 'node:fs';

const [installer, url, notes = ''] = process.argv.slice(2);
if (!installer || !url) {
  console.error('Usage: node scripts/make-update-manifest.mjs <installer.exe> <download-url> [notes]');
  process.exit(1);
}
const version = /_(\d+\.\d+\.\d+)_/.exec(installer)?.[1];
if (!version) {
  console.error('The installer name should contain its version, such as Recipe Manager_1.5.0_x64-setup.exe.');
  process.exit(1);
}
console.log(JSON.stringify({
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: { 'windows-x86_64': { signature: readFileSync(`${installer}.sig`, 'utf8').trim(), url } },
}, null, 2));
