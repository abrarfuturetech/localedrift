function isSection(value) {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function checkPath(messages, path) {
  if (!isSection(messages)) throw new TypeError('Expected a JSON object');
  if (!Array.isArray(path) || path.length === 0) throw new TypeError('Expected a nonempty path');
  for (const key of path) {
    if (typeof key !== 'string') throw new TypeError('Path keys must be strings');
  }
}

export function readPath(messages, path) {
  checkPath(messages, path);
  let current = messages;
  for (const key of path) {
    if (!isSection(current) || !Object.hasOwn(current, key)) return undefined;
    current = current[key];
  }
  return current;
}

export function applyEdit(messages, path, value) {
  checkPath(messages, path);
  if (value !== undefined && typeof value !== 'string' && !isSection(value)) {
    throw new TypeError('Expected a string, an object, or undefined');
  }

  function update(section, index) {
    const key = path[index];
    if (index === path.length - 1) {
      // A computed property defines even "__proto__" as an ordinary JSON key.
      if (value !== undefined) return { ...section, [key]: value };
      const copy = { ...section };
      delete copy[key];
      return copy;
    }
    const present = Object.hasOwn(section, key);
    if (!present && value === undefined) return { ...section };
    const child = present ? section[key] : {};
    if (!isSection(child)) throw new TypeError('Cannot edit inside a non-object value');
    return { ...section, [key]: update(child, index + 1) };
  }

  return update(messages, 0);
}
