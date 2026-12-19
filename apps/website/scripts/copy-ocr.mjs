/**
 * Copie dans public/ocr les fichiers de lecture d'image (tesseract.js) : le navigateur les charge
 * depuis le site, jamais depuis un service extérieur. Lancé avant chaque build.
 */
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'public', 'ocr');
const require = createRequire(join(here, '..', 'package.json'));
const tesseract = dirname(require.resolve('tesseract.js/package.json'));
const core = dirname(
  createRequire(join(tesseract, 'package.json')).resolve('tesseract.js-core/package.json'),
);
const english = dirname(require.resolve('@tesseract.js-data/eng/package.json'));

mkdirSync(out, { recursive: true });
copyFileSync(join(tesseract, 'dist', 'worker.min.js'), join(out, 'worker.min.js'));
for (const name of [
  'tesseract-core-lstm',
  'tesseract-core-simd-lstm',
  'tesseract-core-relaxedsimd-lstm',
]) {
  copyFileSync(join(core, `${name}.wasm.js`), join(out, `${name}.wasm.js`));
}
copyFileSync(
  join(english, '4.0.0_best_int', 'eng.traineddata.gz'),
  join(out, 'eng.traineddata.gz'),
);
