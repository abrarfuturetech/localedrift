import { randomUUID } from 'node:crypto';
import {
  lstatSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { analyze } from './analyze.js';

const help = `Usage: localedrift <source.json> <target.json|directory>... [options]

Check one or more translations against a source catalog. Directories include
only their immediate JSON files. The source and duplicate files are skipped.

  --format text|json|github   Choose stdout format (default text)
  --html PATH                 Also write a standalone .html report
  --fail-on all|errors|none   Fail on any issue, ignore extras, or only report
                             (default all)
  -h, --help                  Show help
  -v, --version               Show the installed version

Exit codes: 0 passed, 1 findings, 2 invalid arguments or file error.`;

function fileId(stat) {
  return `${stat.dev}:${stat.ino}`;
}

function readCatalog(file, stat) {
  if (!stat.isFile() || extname(file).toLowerCase() !== '.json') {
    throw new Error(`Expected a JSON file at ${file}`);
  }
  const bytes = readFileSync(file);
  try {
    const messages = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    return { file, messages };
  } catch (error) {
    // Don't echo potentially sensitive translation text from the parser.
    const location = error.message.match(/line \d+ column \d+/)?.[0];
    throw new Error(`${file} contains invalid UTF-8 or JSON${location ? ' at ' + location : ''}`);
  }
}

function load(sourceFile, paths) {
  const stat = statSync(sourceFile, { bigint: true });
  const source = readCatalog(sourceFile, stat);
  const seen = new Set([fileId(stat)]);
  const targets = [];

  function add(file, info) {
    const id = fileId(info);
    if (seen.has(id)) return;
    targets.push(readCatalog(file, info));
    seen.add(id);
  }

  for (const path of paths) {
    const info = statSync(path, { bigint: true });
    if (!info.isDirectory()) {
      add(path, info);
      continue;
    }
    const files = readdirSync(path, { withFileTypes: true })
      .filter(entry => entry.isFile() && extname(entry.name).toLowerCase() === '.json')
      .map(entry => join(path, entry.name))
      .sort();
    for (const file of files) add(file, statSync(file, { bigint: true }));
  }
  if (!targets.length) throw new Error('No target JSON files found after skipping the source');
  return { source, targets, seen };
}

function saveReport(file, contents, seen) {
  if (extname(file).toLowerCase() !== '.html') throw new Error('--html requires a .html file');
  const existing = lstatSync(file, { bigint: true, throwIfNoEntry: false });
  if (existing && (!existing.isFile() || seen.has(fileId(existing)))) {
    throw new Error(`Refusing to replace ${file}. Choose a separate regular file.`);
  }
  // Rename a fresh file so writes never follow a link or truncate an input.
  const temp = join(dirname(file), `.localedrift-${randomUUID()}.tmp`);
  try {
    writeFileSync(temp, contents, { flag: 'wx', mode: 0o600 });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

function printable(value) {
  return value.replace(/\p{Cc}/gu, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
    .replaceAll('##[', '##\\u005b');
}

function describe({ path, kind, expected, actual }) {
  const pointer = path.map(key => '/' + key.replaceAll('~', '~0').replaceAll('/', '~1')).join('');
  if (kind !== 'placeholder') return pointer;
  return `${pointer}  expected ${expected.join(', ') || 'none'}, found ${actual.join(', ') || 'none'}`;
}

function escapeData(value) {
  return value.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}

function formatResults(source, results, format) {
  if (format === 'json') {
    // Keep the same data when parsed, without emitting a legacy CI command marker.
    return JSON.stringify({ source, targets: results }, null, 2).replaceAll('##[', '##\\u005b');
  }
  const lines = [`LocaleDrift  ${printable(source)}`];
  for (const { file, passed, total, issues } of results) {
    // A filename can itself start with a GitHub workflow command.
    lines.push(`  - ${printable(file)}  ${passed}/${total} passed, ${issues.length} issue${issues.length === 1 ? '' : 's'}`);
    for (const issue of issues) {
      const detail = describe(issue);
      if (format === 'github') {
        const level = issue.kind === 'extra' ? 'warning' : 'error';
        const property = escapeData(file).replaceAll(':', '%3A').replaceAll(',', '%2C');
        lines.push(`::${level} file=${property}::${issue.kind} ${escapeData(detail)}`);
      } else {
        lines.push(`    ${issue.kind.padEnd(12)} ${printable(detail)}`);
      }
    }
  }
  return lines.join('\n');
}

export async function run(args) {
  try {
    const { values, positionals: [sourceFile, ...paths] } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
        format: { type: 'string', default: 'text' },
        html: { type: 'string' },
        'fail-on': { type: 'string', default: 'all' },
      },
    });
    if (values.help) {
      console.log(help);
      return 0;
    }
    if (values.version) {
      console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
      return 0;
    }
    if (!sourceFile || !paths.length) throw new Error('Provide a source and at least one target. See --help.');
    if (!['text', 'json', 'github'].includes(values.format)) throw new Error('Invalid --format. Use text, json or github.');
    const policy = values['fail-on'];
    if (!['all', 'errors', 'none'].includes(policy)) throw new Error('Invalid --fail-on. Use all, errors or none.');

    const { source, targets, seen } = load(sourceFile, paths);
    const results = targets.map(({ file, messages }) => {
      try {
        return { file, ...analyze(source.messages, messages) };
      } catch (error) {
        throw new Error(`${source.file} vs ${file} — ${error.message}`);
      }
    });
    if (values.html !== undefined) {
      const { renderReport } = await import('./report.js');
      saveReport(values.html, renderReport({ source, targets }), seen);
    }
    console.log(formatResults(source.file, results, values.format));
    const failed = policy !== 'none' &&
      results.some(({ issues }) => issues.some(issue => policy === 'all' || issue.kind !== 'extra'));
    return failed ? 1 : 0;
  } catch (error) {
    console.error(`localedrift: ${printable(error.message)}`);
    return 2;
  }
}
