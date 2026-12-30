import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'node_modules', 'stockfish', 'bin');
const destDir = path.join(rootDir, 'public', 'stockfish');

const files = [
  'stockfish-19-lite-single.js',
  'stockfish-19-lite-single.wasm',
];

fs.mkdirSync(destDir, { recursive: true });

for (const file of files) {
  const src = path.join(srcDir, file);
  const dest = path.join(destDir, file);
  if (!fs.existsSync(src)) {
    console.error(`[copy-stockfish] Quelle nicht gefunden: ${src}`);
    process.exit(1);
  }
  const srcStat = fs.statSync(src);
  if (fs.existsSync(dest)) {
    const destStat = fs.statSync(dest);
    if (destStat.size === srcStat.size) {
      continue;
    }
  }
  fs.copyFileSync(src, dest);
  console.log(`[copy-stockfish] Kopiert: ${file} (${Math.round(srcStat.size / 1024)} KB)`);
}

console.log(`[copy-stockfish] Bereit in ${destDir}`);
