// Stellt in dist/ genau die Dateien zusammen, die online gehören. Tests, Skripte und README bleiben draußen.
import { cp, rm } from 'node:fs/promises';

const root = new URL('../', import.meta.url), dist = new URL('dist/', root);
const PUBLIC = ['index.html', 'manifest.webmanifest', 'assets', 'css', 'data', 'js', 'vendor'];

await rm(dist, { recursive: true, force: true });
for (const name of PUBLIC) await cp(new URL(name, root), new URL(name, dist), { recursive: true });
console.log(`dist/ mit ${PUBLIC.length} Einträgen erstellt`);
