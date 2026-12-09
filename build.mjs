// Packs the game into one self-contained HTML file: node build.mjs
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const here = new URL('.', import.meta.url).pathname;
const bundle = async (entry, define = {}) => (await build({ entryPoints: [here + entry], bundle: true, minify: true, format: 'iife', write: false, define, legalComments: 'none', loader: { '.glb': 'binary', '.bin': 'binary', '.webp': 'binary' } })).outputFiles[0].text;
const worker = await bundle('src/worker-entry.js');
const main = await bundle('src/main.js', { __WORKER__: JSON.stringify(worker) });
const html = readFileSync(here + 'page.html', 'utf8').replace('<!--SCRIPT-->', () => `<script>${main.replace(/<\/script/gi, '<\\/script')}</script>`);
writeFileSync(here + 'index.html', html);
console.log(`index.html ${(html.length / 1024).toFixed(0)} KB`);
