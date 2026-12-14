import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const markers = ['CYKEEN_COMPONENT_SHOWCASE_ONLY', '/__design', '/src/dev/design-system-main.tsx'];
let checked = 0;
async function inspect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await inspect(path);
    else if (/\.(?:html|js|css|map|json)$/.test(entry.name)) {
      const content = await readFile(path, 'utf8');
      if (markers.some((marker) => content.includes(marker))) {
        throw new Error(`Development component showcase leaked into production output: ${path}`);
      }
      checked++;
    }
  }
}
await inspect(root);
if (!checked) throw new Error('No production assets were checked');
console.log(`Development showcase excluded from ${checked} production assets.`);
