import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const bin = fileURLToPath(new URL('../bin/localedrift.js', import.meta.url));

function setup(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'localedrift-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const file = name => join(cwd, name);
  const write = (name, data) => writeFileSync(file(name), data);
  const catalog = (name, data) => write(name, JSON.stringify(data));
  const cli = (code, ...args) => {
    const { status, stdout, stderr, error } = spawnSync(process.execPath, [bin, ...args], {
      cwd, encoding: 'utf8',
    });
    assert.ifError(error);
    assert.equal(status, code, `${args.join(' ')}\n${stdout}\n${stderr}`);
    if (code === 2) {
      assert.equal(stdout, '');
      assert.match(stderr, /^localedrift: /);
    } else assert.equal(stderr, '');
    return code === 2 ? stderr : stdout;
  };
  catalog('en.json', { greeting: 'Hello {name}' });
  catalog('fr.json', { greeting: 'Salut {name}' });
  return { cli, file, write, catalog };
}

test('help and version work independently of the current directory', t => {
  const { cli } = setup(t);
  assert.match(cli(0, '-h'), /Usage: localedrift/);
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
  assert.equal(cli(0, '--version').trim(), pkg.version);
});

test('JSON lists sorted, distinct, immediate targets and never includes messages', t => {
  const { cli, file, write, catalog } = setup(t);
  mkdirSync(file('nested'));
  write('nested/bad.json', '!');
  write('notes.md', '!');
  write('it.JSON', '\uFEFF{"greeting":"Ciao {name}"}');
  catalog('es.json', { greeting: 'Hola {nombre}' });
  linkSync(file('en.json'), file('original.json'));
  linkSync(file('fr.json'), file('fr-copy.json'));
  const output = cli(1, 'en.json', '.', 'fr.json', '--format=json');
  assert.deepEqual(JSON.parse(output), {
    source: 'en.json',
    targets: [
      {
        file: 'es.json', total: 1, passed: 0,
        issues: [{ kind: 'placeholder', path: ['greeting'], expected: ['{name}'], actual: ['{nombre}'] }],
      },
      { file: 'fr-copy.json', total: 1, passed: 1, issues: [] },
      { file: 'it.JSON', total: 1, passed: 1, issues: [] },
    ],
  });
});

test('text output uses unambiguous JSON pointers and normalized tokens', t => {
  const { cli, catalog } = setup(t);
  catalog('en.json', { 'a.b': { 'x/~': 'Hi {{ name }}' } });
  catalog('fr.json', { 'a.b': { 'x/~': 'Salut' } });
  const output = cli(1, 'en.json', 'fr.json');
  assert.match(output, /0\/1 passed, 1 issue/);
  assert.match(output, /placeholder +\/a\.b\/x~1~0 +expected \{\{name\}\}, found none/);
});

test('fail-on changes the exit status without hiding findings', t => {
  const { cli, catalog } = setup(t);
  const files = ['en.json', 'fr.json'];
  cli(0, ...files);
  catalog('fr.json', { greeting: 'Salut {name}', old: 'ancien' });
  const findings = cli(1, ...files);
  assert.match(findings, /extra +\/old/);
  assert.equal(cli(0, ...files, '--fail-on', 'errors'), findings);
  catalog('fr.json', {});
  assert.equal(cli(1, ...files, '--fail-on=errors'), cli(0, ...files, '--fail-on=none'));
});

test('workflow annotations escape untrusted properties and message content', {
  skip: process.platform === 'win32' && 'Windows forbids these filename characters',
}, t => {
  const { cli, catalog } = setup(t);
  const file = '::notice::fr,%:\n::warning::.json';
  catalog(file, { 'more%\r\n::error::': 'bonus' });
  const lines = cli(1, 'en.json', file, '--format', 'github').trim().split('\n');
  assert.deepEqual(lines.filter(line => line.trim().startsWith('::')), [
    '::error file=%3A%3Anotice%3A%3Afr%2C%25%3A%0A%3A%3Awarning%3A%3A.json::missing /greeting',
    '::warning file=%3A%3Anotice%3A%3Afr%2C%25%3A%0A%3A%3Awarning%3A%3A.json::extra /more%25%0D%0A::error::',
  ]);
});

test('control characters and legacy command markers cannot produce additional log lines', t => {
  const { cli, catalog } = setup(t);
  const key = '##[warning]alert\n::error::';
  catalog('fr.json', { [key]: 'extra' });
  const output = cli(1, 'en.json', 'fr.json');
  assert.doesNotMatch(output, /##\[|^::/m);
  const json = cli(1, 'en.json', 'fr.json', '--format=json');
  assert.doesNotMatch(json, /##\[/);
  assert.deepEqual(JSON.parse(json).targets[0].issues.find(i => i.kind === 'extra').path, [key]);
});

test('usage, catalog validation, parsing and filesystem errors exit 2', t => {
  const { cli, write, catalog } = setup(t);
  cli(2);
  cli(2, 'en.json', '--unknown');
  cli(2, 'en.json', 'fr.json', '--format', 'xml');
  cli(2, 'en.json', 'fr.json', '--fail-on', 'missing');
  cli(2, 'en.json', 'en.json');
  cli(2, 'en.json', 'missing.json');
  cli(2, '.', 'fr.json');
  write('fr.json', '{ "private": "secret"');
  const parseError = cli(2, 'en.json', 'fr.json', '--fail-on', 'none');
  assert.match(parseError, /fr\.json/);
  assert.doesNotMatch(parseError, /secret/);
  write('fr.json', Buffer.from([0xff]));
  cli(2, 'en.json', 'fr.json');
  catalog('fr.json', []);
  assert.match(cli(2, 'en.json', 'fr.json'), /fr\.json/);
  catalog('en.json', { bad: null });
  catalog('fr.json', {});
  assert.match(cli(2, 'en.json', 'fr.json'), /en\.json/);
});

test('HTML report can be refreshed without affecting JSON stdout or policy', t => {
  const { cli, catalog, file, write } = setup(t);
  catalog('fr.json', {});
  write('report.html', 'old');
  const output = cli(1, 'en.json', 'fr.json', '--format', 'json', '--html', 'report.html');
  assert.equal(JSON.parse(output).targets[0].issues[0].kind, 'missing');
  assert.match(readFileSync(file('report.html'), 'utf8'), /<!doctype html>/i);
});

test('HTML output refuses inputs, hard links to inputs and non-HTML paths', t => {
  const { cli, file } = setup(t);
  const before = readFileSync(file('en.json'), 'utf8');
  linkSync(file('en.json'), file('alias.html'));
  for (const path of ['en.json', 'alias.html', 'other.txt', 'absent/report.html']) {
    cli(2, 'en.json', 'fr.json', '--html', path);
  }
  assert.equal(readFileSync(file('en.json'), 'utf8'), before);
});

test('an explicit source alias is skipped and HTML writes refuse symbolic links', {
  skip: process.platform === 'win32' && 'Symbolic links may require elevated privileges',
}, t => {
  const { cli, file } = setup(t);
  symlinkSync('en.json', file('alias.json'));
  symlinkSync('fr.json', file('report.html'));
  const output = cli(0, 'en.json', 'alias.json', 'fr.json', '--format=json');
  assert.equal(JSON.parse(output).targets.length, 1);
  assert.match(cli(2, 'en.json', 'fr.json', '--html', 'report.html'), /Refusing/);
  assert.equal(JSON.parse(readFileSync(file('fr.json'))).greeting, 'Salut {name}');
});
