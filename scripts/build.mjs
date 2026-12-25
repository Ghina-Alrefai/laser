/*
 * Builds the folder that gets published to Cloudflare Pages: deploy/
 * Only the app itself is copied. data/seed.json (real customer phone numbers),
 * archive/, dist/ and project notes are deliberately left out.
 */
import { rmSync, mkdirSync, cpSync, existsSync, readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'deploy');
const INCLUDE = [
  'index.html', 'manifest.webmanifest', 'sw.js', '_headers',
  'css', 'js', 'vendor',
  'assets/logo.png', 'assets/icon-192.png', 'assets/icon-512.png'
];
const FORBIDDEN = ['data', 'seed.json', 'archive', 'dist', 'CLAUDE.md', 'README.md', '.vscode', 'node_modules'];

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const p of INCLUDE) {
  const src = join(root, p);
  if (!existsSync(src)) throw new Error('Missing file: ' + p);
  cpSync(src, join(out, p), { recursive: true });
}

// Safety net: fail loudly if anything private slipped in.
const walk = d => readdirSync(d).flatMap(n => { const f = join(d, n); return statSync(f).isDirectory() ? [f, ...walk(f)] : [f]; });
const files = walk(out);
const bad = files.filter(f => FORBIDDEN.some(x => f.split(/[\\/]/).includes(x)));
if (bad.length) throw new Error('Private files in deploy/: ' + bad.join(', '));
for (const f of files.filter(f => /\.(js|html|css|json)$/.test(f) && !f.includes('vendor'))) {
  if (/09\d{8}/.test(readFileSync(f, 'utf8'))) throw new Error('Looks like a phone number in ' + f);
}

// Stamp the service-worker cache with the build time so every deploy refreshes offline copies.
const sw = join(out, 'sw.js');
writeFileSync(sw, readFileSync(sw, 'utf8').replace(/const CACHE = '[^']*';/, `const CACHE = 'plm-${Date.now().toString(36)}';`));

const size = files.filter(f => statSync(f).isFile()).reduce((s, f) => s + statSync(f).size, 0);
console.log(`deploy/ ready: ${files.filter(f => statSync(f).isFile()).length} files, ${(size / 1024).toFixed(0)} KB`);
