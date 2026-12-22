import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { renderReport } from '../src/report.js';

const source = { file: 'en.json', messages: { hello: 'Hello {name}' } };
const target = { file: 'es.json', messages: { hello: 'Hola {nombre}' } };

test('reports are reproducible, offline and use the exact bundled module in their policy', () => {
  const model = { source, targets: [target] };
  const html = renderReport(model);
  assert.equal(html, renderReport(model));
  const [, js] = html.match(/<script type="module">([\s\S]*?)<\/script>/);
  const hash = createHash('sha256').update(js).digest('base64');
  assert.ok(html.includes("script-src 'sha256-" + hash + "'"));
  assert.ok(html.includes("default-src 'none'"));
  assert.doesNotMatch(html, /<(?:link|script|img)\b[^>]+(?:href|src)=/i);
  assert.match(js, /function analyze\(/);
  assert.match(js, /function applyEdit\(/);
});

test('translation strings, file names and keys cannot terminate the data block', () => {
  const tricky = '</ScRiPt><img src=x onerror=alert(1)><!--';
  const messages = JSON.parse('{"__proto__":{"key":"A"}}');
  messages[tricky] = tricky;
  const model = {
    source: { file: tricky, messages },
    targets: [{ file: 'ar.json', messages: { name: 'مرحبا', extra: tricky } }],
  };
  const html = renderReport(model);
  assert.ok(!html.includes(tricky));
  const data = html.match(/<script id="catalogs" type="application\/json">([\s\S]*?)<\/script>/)[1];
  assert.deepEqual(JSON.parse(data), model);
  assert.equal(html.match(/<\/script>/gi).length, 2);
});

test('the report API rejects invalid inputs before returning a broken document', () => {
  assert.throws(() => renderReport({ source, targets: [] }), /target/);
  assert.throws(() => renderReport({ source, targets: [{ messages: {} }] }), /file name/);
  assert.throws(() => renderReport({ source, targets: [{ file: 'x', messages: [] }] }), /Target/);
  assert.throws(() => renderReport({ source: { file: 'x', messages: {} }, targets: [target] }), /empty/);
});
