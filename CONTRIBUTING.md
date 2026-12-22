# Contributing to LocaleDrift

The CLI checks translation catalogs. Its offline report lets a translator
review issues, edit messages, and download corrected JSON without installing
Node.js or uploading a catalog.

## Run locally

Use Node.js 22 or newer. There are no dependencies to install.

```sh
node bin/localedrift.js --help
npm test
npm run demo
```

The demo includes deliberate translation mistakes. For report changes, open
the generated HTML offline, fix a message, and check the downloaded JSON
with the CLI.

## Good first contributions

- Reproduce a missed or incorrectly flagged placeholder in
  [the analyzer tests](test/analyze.test.js). Include a valid translation
  alongside the failing case.
- Try the report with a keyboard or a right-to-left translation. Describe
  where focus or text direction makes editing difficult.
- Improve a confusing CLI diagnostic and check its output and exit code in
  [the CLI tests](test/cli.test.js).

In your pull request, explain what changed and how you checked it. Use
small, invented messages in examples and bug reports. Generated reports
contain the full input catalogs.
