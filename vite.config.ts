import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** Writes `sw.js`, which keeps one complete build on the phone for the Android app. */
const offline: Plugin = {
  name: 'offline',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const page = bundle['index.html'];
    if (page?.type !== 'asset') throw new Error('The build has no index.html');
    const files = Object.keys(bundle).filter((file) => file !== 'index.html');
    const constants = `const PAGE = ${JSON.stringify(String(page.source))};\nconst FILES = ${JSON.stringify(files)};\n`;
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: constants + readFileSync('src/sw.js', 'utf8') });
  },
};

// Relative addresses, because GitHub Pages serves the game from /ascension/ and not from the top.
export default defineConfig({ base: './', plugins: [offline] });
