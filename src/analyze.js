const field = String.raw`\s*[\p{L}\p{N}_][\p{L}\p{N}_.-]*\s*`;
const tokenPattern = new RegExp([
  /%%/.source,
  /%(?:[1-9]\d*\$)?[sdif]/.source,
  String.raw`\{\{${field}\}\}`,
  String.raw`(?<!\{)[$%]?\{${field}\}(?!\})`,
].join('|'), 'gu');

function placeholders(message) {
  let position = 0;
  const tokens = [];
  for (const [token] of message.matchAll(tokenPattern)) {
    if (token === '%%') continue;
    // Preserve argument order when comparing unnumbered printf placeholders.
    tokens.push(/^%[sdif]$/.test(token)
      ? `%${++position}$${token[1]}`
      : token.replace(/\s/g, ''));
  }
  return tokens.sort();
}

function isGroup(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Count and validate even the branches hidden by an incompatible translation.
function countSource(value, path) {
  if (typeof value === 'string') {
    if (!value.trim()) throw new TypeError(`Source string at ${JSON.stringify(path)} is blank`);
    return 1;
  }
  if (!isGroup(value)) {
    throw new TypeError(`Source value at ${JSON.stringify(path)} must be a string or object`);
  }
  const keys = Object.keys(value);
  if (!keys.length) throw new TypeError(`Source object at ${JSON.stringify(path)} is empty`);
  let count = 0;
  for (const key of keys) count += countSource(value[key], [...path, key]);
  return count;
}

/** Compare two parsed JSON catalogs. Paths preserve each key verbatim. */
export function analyze(source, target) {
  if (!isGroup(source)) throw new TypeError('Source must be a JSON object');
  if (!isGroup(target)) throw new TypeError('Target must be a JSON object');
  const total = countSource(source, []);
  const missing = Symbol('missing');
  const issues = [];
  let passed = 0;

  function visit(reference, translation, path) {
    if (isGroup(reference)) {
      if (translation !== missing && !isGroup(translation)) {
        issues.push({ kind: 'type', path });
        return;
      }
      const group = translation === missing ? {} : translation;
      const keys = new Set([...Object.keys(reference), ...Object.keys(group)]);
      for (const key of [...keys].sort()) {
        const child = [...path, key];
        if (!Object.hasOwn(reference, key)) {
          issues.push({ kind: 'extra', path: child });
        } else {
          visit(reference[key], Object.hasOwn(group, key) ? group[key] : missing, child);
        }
      }
      return;
    }

    if (translation === missing) {
      issues.push({ kind: 'missing', path });
    } else if (typeof translation !== 'string') {
      issues.push({ kind: 'type', path });
    } else if (!translation.trim()) {
      issues.push({ kind: 'blank', path });
    } else {
      const expected = placeholders(reference);
      const actual = placeholders(translation);
      if (expected.length !== actual.length || expected.some((token, i) => token !== actual[i])) {
        issues.push({ kind: 'placeholder', path, expected, actual });
      } else {
        passed++;
      }
    }
  }

  visit(source, target, []);
  return { total, passed, issues };
}
