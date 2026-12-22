import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEdit, readPath } from '../src/edits.js';

test('replaces a leaf without changing its input or copying unrelated sections', () => {
  const messages = Object.freeze({ menu: Object.freeze({ open: 'Open' }), footer: {} });
  const edited = applyEdit(messages, ['menu', 'open'], 'Ouvrir');
  assert.equal(readPath(edited, ['menu', 'open']), 'Ouvrir');
  assert.equal(messages.menu.open, 'Open');
  assert.equal(edited.footer, messages.footer);
});

test('creates missing sections and keeps literal dots and empty keys intact', () => {
  const edited = applyEdit({}, ['a.b', '', 'save'], '保存');
  assert.deepEqual(edited, { 'a.b': { '': { save: '保存' } } });
  assert.equal(readPath(edited, ['a', 'b']), undefined);
});

test('removing an extra subtree keeps its parent and creates no missing sections', () => {
  const messages = { labels: { old: { one: '1' } } };
  const edited = applyEdit(messages, ['labels', 'old'], undefined);
  assert.deepEqual(edited, { labels: {} });
  assert.deepEqual(applyEdit(edited, ['missing', 'extra'], undefined), edited);
  assert.equal(messages.labels.old.one, '1');
});

test('malformed sections require explicit replacement before nesting edits', () => {
  for (const value of [null, 'text', false, 0, []]) {
    const messages = { title: value };
    assert.equal(readPath(messages, ['title', 'short']), undefined);
    assert.throws(() => applyEdit(messages, ['title', 'short'], 'hi'), TypeError);
    const repaired = applyEdit(messages, ['title'], {});
    assert.deepEqual(applyEdit(repaired, ['title', 'short'], 'hi'), { title: { short: 'hi' } });
  }
});

test('prototype names are ordinary own keys and never traverse inherited values', () => {
  const input = JSON.parse('{"__proto__":{"keep":"yes"}}');
  assert.equal(readPath({}, ['__proto__']), undefined);
  assert.equal(readPath(input, ['constructor', 'prototype']), undefined);
  const first = applyEdit(input, ['__proto__', 'localeDriftTest'], 'one');
  const second = applyEdit(first, ['constructor', 'prototype', 'localeDriftTest'], 'two');
  assert.equal(readPath(second, ['__proto__', 'keep']), 'yes');
  assert.equal(readPath(second, ['__proto__', 'localeDriftTest']), 'one');
  assert.equal(readPath(second, ['constructor', 'prototype', 'localeDriftTest']), 'two');
  assert.equal(Object.getPrototypeOf(second), Object.prototype);
  assert.equal(Object.hasOwn(Object.prototype, 'localeDriftTest'), false);
  assert.equal(Object.hasOwn(input.__proto__, 'localeDriftTest'), false);
  assert.deepEqual(applyEdit(first, ['__proto__'], undefined), {});
});

test('rejects invalid roots, paths and replacement values', () => {
  for (const fn of [readPath, applyEdit]) {
    for (const root of [null, [], 'string', new Date()]) {
      assert.throws(() => fn(root, ['key']), TypeError);
    }
    for (const path of [null, [], 'key', ['key', 1], Array(1)]) {
      assert.throws(() => fn({}, path), TypeError);
    }
  }
  for (const value of [1, null, [], new Date(), true]) {
    assert.throws(() => applyEdit({}, ['key'], value), TypeError);
  }
});
