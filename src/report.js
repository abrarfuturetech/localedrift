import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { analyze } from './analyze.js';

function asset(file) {
  return readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
}

/** Produce a single file that a translator can use without a server. */
export function renderReport({ source, targets }) {
  if (!targets?.length) throw new TypeError('Provide at least one target');
  for (const entry of [source, ...targets]) {
    if (typeof entry.file !== 'string') throw new TypeError('Each catalog needs a file name');
    if (entry !== source) analyze(source.messages, entry.messages);
  }
  // All three assets share one ES module. No catalog text belongs in executable code.
  const script = ['analyze.js', 'edits.js', 'review.js'].map(asset).join('\n');
  const digest = createHash('sha256').update(script).digest('base64');
  const data = JSON.stringify({ source, targets }).replaceAll('<', '\\u003c');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Translation review · LocaleDrift</title>
<style>${asset('review.css')}</style>
</head>
<body>
<header>
  <div class="wrap top">
    <div class="brand"><svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#154b40"/>
      <path d="M7 8h10v4H7zm0 6h18v4H7zm8 6h10v4H15z" fill="#a5eeab"/>
    </svg>LocaleDrift</div>
    <span class="offline">Offline report</span>
    <div class="tools">
      <button id="undo" disabled><svg viewBox="0 0 20 20"><path d="M8 4 3 9l5 5M3 9h9a5 5 0 0 1 5 5v2"/></svg>Undo</button>
      <button id="download" class="primary"><svg viewBox="0 0 20 20"><path d="M10 2v10M6 8l4 4 4-4M3 13v4h14v-4"/></svg><span>Download JSON</span></button>
    </div>
  </div>
</header>
<main class="wrap">
  <div class="heading">
    <div><h1>Translation review</h1><p id="summary"></p></div>
    <span class="source">Source <code id="source"></code></span>
  </div>
  <nav id="locales" aria-label="Translation files"></nav>
  <section class="workspace">
    <div class="queue">
      <div class="filters">
        <div class="line">
          <h2>Issues <span id="count"></span></h2>
          <select id="filter" aria-label="Filter by issue type"><option value="">All types</option></select>
        </div>
        <label class="search">
          <svg viewBox="0 0 20 20"><circle cx="8.5" cy="8.5" r="5.5"/><path d="m13 13 4 4"/></svg>
          <input id="search" type="search" aria-label="Search keys or text" placeholder="Search keys or text">
        </label>
      </div>
      <div id="issues" aria-label="Issues"></div>
    </div>
    <article id="editor" aria-label="Translation editor"></article>
  </section>
  <footer><span id="status" role="status" aria-live="polite"></span>
    <span>Edits stay in this tab. Download each file to keep your changes.</span>
  </footer>
</main>
<noscript>Enable JavaScript to inspect translations and save fixes.</noscript>
<script id="catalogs" type="application/json">${data}</script>
<script type="module">${script}</script>
</body></html>\n`;
}
