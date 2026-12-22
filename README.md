# LocaleDrift

**Catch broken translations in CI and hand the fixes to a translator in one offline HTML file.**

A checkout page expects `Welcome back, {name}!`. The Spanish catalog says
`¡Hola de nuevo, {nombre}!`. Both strings look fine in review, but the app
only passes a variable called `name`. LocaleDrift flags the mismatch, shows
the original text, and checks the correction before the translator downloads
the updated JSON.

No dependencies, accounts, translation APIs or build step. The checker needs
Node.js 22 or newer. The person reviewing the report only needs a browser.

## Try it in under a minute

```sh
git clone https://github.com/abrarfuturetech/localedrift.git
cd localedrift
npm run demo
```

Open `report.html` in a browser. Choose **Spanish**, change `{nombre}` to
`{name}` in the greeting and click **Apply fix**. The passing count goes
from 9 to 10 of 12. Try undo, search for `receipt`, or switch to Hindi and
fill in the one missing message.

| Example file | Passing strings | What to check |
| --- | ---: | --- |
| Spanish | 9 / 12 | Renamed variable, blank button, missing receipt, extra legacy key |
| French | 10 / 12 | Lost item count and a boolean in place of text |
| Hindi | 11 / 12 | Missing receipt |
| Malayalam | 12 / 12 | All checks pass |

**Download each edited file before closing the tab.** Drafts stay in memory
while you switch issues. Only applied changes appear in the download.
The input files on disk stay untouched. Review the diff before replacing a
catalog, especially when removing an extra key or replacing a section.

## Check your own files

Run from this checkout or use `npm link` for a local `localedrift` command.

```sh
node bin/localedrift.js locales/en.json locales/ --html review.html
node bin/localedrift.js locales/en.json locales/es.json locales/fr.json --format json
```

A directory includes its immediate JSON files in filename order. The source
and repeated files are skipped. The first example writes a report even when
the check exits with findings. An existing regular report at the same path
will be replaced.

| Option | Behavior |
| --- | --- |
| `--format text` | Default. Shows JSON Pointer paths and expected tokens. |
| `--format json` | Returns a source path and results per target, without message values. |
| `--format github` | Emits GitHub Actions errors for failed checks and warnings for extra keys. |
| `--html PATH` | Also writes a self-contained report to an existing directory. Use an `.html` filename. |
| `--fail-on all` | Default. Any issue fails the check. |
| `--fail-on errors` | Extra keys alone do not fail the check. |
| `--fail-on none` | Shows all findings and fails only on input or execution errors. |

Exit codes are **0** for success under the selected policy, **1** for findings
and **2** for invalid arguments, invalid catalogs or file errors.

### Use it in GitHub Actions

Install directly from this GitHub repository in your application and commit
the resulting package lock. For reproducible installs, review and pin the
commit you want to use.

```sh
npm install --save-dev github:abrarfuturetech/localedrift
```

Add these steps after checking out your project and setting up Node.js 22+
in your workflow.

```yaml
- run: npm ci
- name: Check translations
  run: npx --no-install localedrift locales/en.json locales/ --format github --fail-on errors
```

Use `--html` locally to investigate failures. **The HTML includes every
input message and file path**, including strings that passed. Only share
it with people authorized to read those catalogs. The JSON and text formats
still contain paths, key names and placeholder names.

### Use the library

```js
import { analyze } from 'localedrift';

const result = analyze({ title: 'Hi {name}' }, { title: 'Hola {nombre}' });
console.log(result.issues[0]);
// { kind: 'placeholder', path: ['title'], expected: ['{name}'], actual: ['{nombre}'] }
```

`analyze(source, target)` accepts two parsed JSON objects. It returns
`{ total, passed, issues }`. A path is an array of exact keys, so a literal
`a.b` is distinct from nested `a` and `b`. For a standalone report, call
`renderReport({ source, targets })` from `localedrift/report`, where the
source and each item of the targets array have the shape `{ file, messages }`.

## Check coverage

- Use UTF-8 JSON objects with nested objects and nonblank source strings.
  Arrays, numbers, nulls and empty objects in the source are invalid.
- Each missing, blank or mismatched string is flagged. An extra subtree or
  incompatible section produces one issue at its root. Extra keys do not
  change the percentage of required strings that pass.
- The checker compares named tokens such as `{name}`, `{{ count }}`,
  `${price}` and `%{unit}`, preserving case, repetition and delimiter style.
  Named tokens can move. Simple printf forms `%s`, `%d`, `%i` and `%f` use
  argument positions, so `%2$d %1$s` can match `%s %d`. A doubled percent
  sign is treated as an escape.
- Full ICU MessageFormat, complex printf directives, duplicate JSON keys
  and linguistic accuracy are outside the scope of these checks. Human
  review is still essential.

## Contributing

Run `npm test` to check the analyzer, command line, safe edits and HTML
generation. See the [contribution guide](CONTRIBUTING.md) for small changes
that would help real translators.

[MIT license](LICENSE)
