import assert from 'node:assert/strict';
import test from 'node:test';
import { analyze } from '../src/analyze.js';

test('counts valid strings and reports per-leaf gaps in key order', () => {
  const source = { save: 'Save', cart: { title: 'Basket', pay: 'Pay' }, back: 'Back' };
  const target = { save: 'Guardar', old: { another: 'Otra' }, back: ' \n\t' };
  assert.deepEqual(analyze(source, target), {
    total: 4,
    passed: 1,
    issues: [
      { kind: 'blank', path: ['back'] },
      { kind: 'missing', path: ['cart', 'pay'] },
      { kind: 'missing', path: ['cart', 'title'] },
      { kind: 'extra', path: ['old'] },
    ],
  });
});

test('one invalid branch reports one type issue and no passes below it', () => {
  const source = { nav: { top: 'Up', bottom: 'Down' }, pay: 'Pay' };
  const target = { nav: 'Nav', pay: 'Payer' };
  assert.deepEqual(analyze(source, target), {
    total: 3, passed: 1, issues: [{ kind: 'type', path: ['nav'] }],
  });
  for (const value of [{}, false, 0, null, ['Pay']]) {
    assert.deepEqual(analyze({ pay: 'Pay' }, { pay: value }).issues,
      [{ kind: 'type', path: ['pay'] }]);
  }
});

test('preserves literal dots, empty keys and prototype-like keys without mutation', () => {
  const source = JSON.parse('{"a.b":"Literal","a":{"b":"Nested"},"__proto__":{"":"Empty"},"toString":"Test"}');
  const target = Object.freeze({ a: Object.freeze({ b: 'Nested' }), constructor: 'Extra' });
  assert.deepEqual(analyze(source, target), {
    total: 4,
    passed: 1,
    issues: [
      { kind: 'missing', path: ['__proto__', ''] },
      { kind: 'missing', path: ['a.b'] },
      { kind: 'extra', path: ['constructor'] },
      { kind: 'missing', path: ['toString'] },
    ],
  });
  assert.equal(analyze(source, structuredClone(source)).passed, 4);
});

test('ignores inherited properties on both catalogs', () => {
  const source = Object.assign(Object.create({ inherited: 'Hidden' }), { own: 'Source' });
  const target = Object.create({ own: 'Inherited' });
  assert.deepEqual(analyze(source, target), {
    total: 1, passed: 0, issues: [{ kind: 'missing', path: ['own'] }],
  });
});

test('rejects malformed roots and identifies invalid source paths even under a type conflict', () => {
  for (const root of [null, false, 1, [], 'text']) {
    assert.throws(() => analyze(root, {}), /source.*object/i);
    assert.throws(() => analyze({ a: 'A' }, root), /target.*object/i);
  }
  assert.throws(() => analyze({}, {}), /empty/i);
  for (const child of [null, false, 1, [], {}, '', '  \n']) {
    assert.throws(() => analyze({ section: { child } }, { section: 'Text' }),
      /\["section","child"\]/);
  }
});

test('matches reordered named tokens and normalizes interior spacing', () => {
  const source = { title: 'Hi {user.name} {{ count }} ${price} %{unit} {0} {clé}' };
  const target = { title: '{ 0 } { clé } %{ unit } ${ price } {{count}} { user.name }' };
  assert.deepEqual(analyze(source, target), { total: 1, passed: 1, issues: [] });
});

test('compares placeholders as multisets, preserving delimiter style and case', () => {
  const source = { greeting: '{name} and {name}, {{Count}}' };
  const target = { greeting: '{name} et ${name}, {{count}}' };
  assert.deepEqual(analyze(source, target).issues, [{
    kind: 'placeholder', path: ['greeting'],
    expected: ['{name}', '{name}', '{{Count}}'],
    actual: ['${name}', '{name}', '{{count}}'],
  }]);
  assert.deepEqual(analyze({ a: 'Help' }, { a: '{extra}' }).issues[0].expected, []);
  assert.deepEqual(analyze({ a: '{who}' }, { a: '{{who}' }).issues[0].actual, []);
});

test('normalizes printf positions, allows numbered reordering and ignores escaped percents', () => {
  const source = { size: '%s: %d %i %f %%s', dates: '%2$s to %1$s', count: '%%%d' };
  const target = { size: '%3$i %4$f %2$d %1$s', dates: '%1$s – %2$s', count: '%d' };
  assert.deepEqual(analyze(source, target), { total: 3, passed: 3, issues: [] });
  assert.deepEqual(analyze({ item: '%s %d' }, { item: '%d %s' }).issues, [{
    kind: 'placeholder', path: ['item'],
    expected: ['%1$s', '%2$d'], actual: ['%1$d', '%2$s'],
  }]);
});
