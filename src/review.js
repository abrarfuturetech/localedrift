// Inlined by report.js in the same module as analyze.js and edits.js.
const byId = id => document.getElementById(id);
const { source, targets } = JSON.parse(byId('catalogs').textContent);
const labels = {
  placeholder: 'Placeholder', missing: 'Missing key', blank: 'Blank text',
  type: 'Wrong type', extra: 'Extra key',
};
const files = targets.map(({ file, messages }) => ({
  file, messages, result: analyze(source.messages, messages),
  drafts: new Map(), history: [], selected: '', downloaded: messages,
}));
let active = files.find(file => file.result.issues.length) || files[0];
const nameOf = path => path.split(/[\\/]/).pop();
const keyOf = issue => JSON.stringify(issue.path);
const pointer = path => path.map(key => '/' + key.replaceAll('~', '~0').replaceAll('/', '~1')).join('');
const pretty = value => typeof value === 'string' ? value : JSON.stringify(value, null, 2);
const status = text => { byId('status').textContent = text; };

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text, action, className) {
  const node = element('button', text, className);
  node.onclick = action;
  return node;
}

function language(file) {
  const code = nameOf(file).replace(/\.json$/i, '').replaceAll('_', '-');
  try {
    return new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }).of(code) || code;
  } catch {
    return code;
  }
}

function renderFiles() {
  const nav = byId('locales');
  nav.replaceChildren();
  let total = 0;
  for (const item of files) {
    const { passed, total: size, issues } = item.result;
    total += issues.length;
    const percent = Math.round(passed / size * 100);
    const node = button('', () => {
      active = item;
      byId('search').value = byId('filter').value = '';
      status('');
      render();
    }, 'locale');
    node.setAttribute('aria-pressed', String(item === active));
    node.title = item.file;
    const top = element('div', undefined, 'line');
    const title = element('strong', language(item.file));
    const score = element('span', percent + '%');
    top.append(title, score);
    const meter = element('progress');
    meter.max = size;
    meter.value = passed;
    meter.setAttribute('aria-label', passed + ' of ' + size + ' strings passed');
    const detail = element('div', undefined, 'line meta');
    const duplicate = files.some(other => other !== item && nameOf(other.file) === nameOf(item.file));
    const filename = duplicate ? item.file : nameOf(item.file);
    const changed = item.drafts.size || item.messages !== item.downloaded;
    detail.append(element('code', filename + (changed ? ' •' : '')),
      element('span', issues.length ? issues.length + (issues.length === 1 ? ' issue' : ' issues') : 'All clear'));
    node.append(top, meter, detail);
    nav.append(node);
  }
  byId('summary').textContent = total + (total === 1 ? ' issue across ' : ' issues across ') +
    files.length + (files.length === 1 ? ' translation file' : ' translation files');
  byId('undo').disabled = !active.history.length;
  byId('download').querySelector('span').textContent = 'Download ' + nameOf(active.file);
}

function visibleIssues() {
  const query = byId('search').value.toLowerCase().trim();
  const filter = byId('filter').value;
  return active.result.issues.filter(issue => {
    if (filter && issue.kind !== filter) return false;
    if (!query) return true;
    return [pointer(issue.path), readPath(source.messages, issue.path), readPath(active.messages, issue.path)]
      .some(text => typeof text === 'string' && text.toLowerCase().includes(query));
  });
}

function badge(kind) {
  return element('span', labels[kind], 'badge ' + kind);
}

function renderQueue() {
  const list = byId('issues');
  const issues = visibleIssues();
  list.replaceChildren();
  byId('count').textContent = issues.length;
  const current = issues.find(issue => keyOf(issue) === active.selected) || issues[0];
  active.selected = current ? keyOf(current) : '';
  if (issues.length === 0) {
    const filtered = active.result.issues.length > 0;
    list.append(element('p', filtered ? 'No matching issues' : 'No issues left', 'empty'));
    if (filtered) list.append(button('Clear filters', () => {
      byId('search').value = byId('filter').value = '';
      renderQueue();
    }, 'clear'));
  }
  for (const issue of issues) {
    const id = keyOf(issue);
    const item = button('', () => {
      active.selected = id;
      status('');
      renderQueue();
      (byId('translation') || byId('apply')).focus();
    }, 'issue');
    item.setAttribute('aria-pressed', String(current === issue));
    item.append(element('code', pointer(issue.path)), badge(issue.kind));
    if (active.drafts.has(id)) item.append(element('span', 'Draft', 'draft'));
    list.append(item);
  }
  renderEditor(current);
  const selected = list.querySelector('[aria-pressed="true"]');
  if (selected) {
    const distance = selected.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (distance < 0 || distance + selected.offsetHeight > list.clientHeight) list.scrollTop += distance;
  }
}

function renderEditor(issue) {
  const editor = byId('editor');
  editor.replaceChildren();
  if (!issue) {
    const done = !active.result.issues.length;
    const box = element('div', undefined, 'done');
    box.append(element('h2', done ? 'All checks passed' : 'Nothing matches your filters'),
      element('p', done ? 'Download ' + nameOf(active.file) + ' to keep a copy.' : 'Try a different key or issue type.'));
    editor.append(box);
    return;
  }
  const { kind, path } = issue;
  const original = readPath(source.messages, path);
  const current = readPath(active.messages, path);
  const remove = kind === 'extra';
  const section = !remove && typeof original === 'object';
  const id = keyOf(issue);
  const initial = typeof current === 'string' ? current : '';
  const heading = element('div', undefined, 'line key');
  heading.append(element('code', pointer(path)), badge(kind));
  editor.append(heading);
  const label = remove ? 'Current value' : 'Source · ' + nameOf(source.file);
  const snippet = element('pre', pretty(remove ? current : original), 'snippet');
  snippet.dir = 'auto';
  editor.append(element('h3', label), snippet);
  const note = element('p', '', 'note');
  note.id = 'note';
  note.setAttribute('role', 'status');
  const actions = element('div', undefined, 'actions');
  const apply = button(remove ? 'Remove key' : section ? 'Create section' : 'Apply fix', () => {
    const value = remove ? undefined : section ? {} : input.value;
    const messages = applyEdit(active.messages, path, value);
    const result = analyze(source.messages, messages);
    if (result.issues.some(other => keyOf(other) === id)) return;
    const position = visibleIssues().indexOf(issue);
    active.history.push({ messages: active.messages, selected: id });
    active.drafts.delete(id);
    active.messages = messages;
    active.result = result;
    const next = visibleIssues();
    active.selected = next.length ? keyOf(next[Math.min(position, next.length - 1)]) : '';
    render();
    status('Updated ' + pointer(path) + ' in ' + nameOf(active.file));
    (byId('translation') || byId('apply') || byId('download')).focus();
  }, remove ? 'remove' : 'primary');
  apply.id = 'apply';
  let input;
  if (remove) {
    note.textContent = 'This key is absent from the source. Removing it also removes any nested values.';
  } else {
    if (kind === 'type') {
      editor.append(element('h3', 'Current value · ' + nameOf(active.file)), element('pre', pretty(current), 'snippet'));
    }
    if (section) {
      note.textContent = 'Replace the current value with an empty section, then fill in each missing translation.';
    } else {
      const fieldLabel = element('label', 'Translation · ' + nameOf(active.file));
      fieldLabel.htmlFor = 'translation';
      input = element('textarea');
      input.id = 'translation';
      input.dir = 'auto';
      input.value = active.drafts.get(id) ?? initial;
      input.placeholder = 'Write a translation…';
      input.setAttribute('aria-describedby', 'note');
      const reset = button('Discard draft', () => {
        input.value = initial;
        input.oninput();
        input.focus();
      }, 'clear');
      actions.append(reset);
      const validate = () => {
        const problem = analyze({ value: original }, { value: input.value }).issues[0];
        apply.disabled = Boolean(problem);
        reset.hidden = !active.drafts.has(id);
        note.textContent = !problem ? 'Ready to apply' : problem.kind === 'blank'
          ? 'Enter a non-empty translation.'
          : 'Expected ' + (problem.expected.join(', ') || 'no placeholders') +
            ' · Found ' + (problem.actual.join(', ') || 'none');
        note.classList.toggle('valid', !problem);
      };
      input.oninput = () => {
        if (input.value === initial) active.drafts.delete(id);
        else active.drafts.set(id, input.value);
        const row = byId('issues').querySelector('[aria-pressed="true"]');
        row.querySelector('.draft')?.remove();
        if (active.drafts.has(id)) row.append(element('span', 'Draft', 'draft'));
        validate();
        renderFiles();
      };
      input.onkeydown = event => {
        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') apply.click();
      };
      validate();
      editor.append(fieldLabel, input);
    }
  }
  actions.append(apply);
  editor.append(note, actions);
}

function render() {
  renderFiles();
  renderQueue();
}

byId('source').textContent = nameOf(source.file);
byId('source').title = source.file;
for (const [kind, label] of Object.entries(labels)) byId('filter').add(new Option(label, kind));
byId('search').oninput = byId('filter').onchange = renderQueue;
byId('undo').onclick = () => {
  const previous = active.history.pop();
  if (!previous) return;
  active.messages = previous.messages;
  active.selected = previous.selected;
  active.result = analyze(source.messages, active.messages);
  byId('filter').value = byId('search').value = '';
  render();
  status('Undid the last change in ' + nameOf(active.file));
};
byId('download').onclick = () => {
  if (active.drafts.size && !confirm('Unapplied drafts will be left out. Download applied changes only?')) return;
  const blob = new Blob([JSON.stringify(active.messages, null, 2) + '\n'], { type: 'application/json' });
  const link = element('a');
  link.href = URL.createObjectURL(blob);
  link.download = nameOf(active.file);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  active.downloaded = active.messages;
  renderFiles();
  status('Requested download of ' + link.download);
};
window.addEventListener('beforeunload', event => {
  if (files.some(file => file.messages !== file.downloaded || file.drafts.size)) {
    event.preventDefault();
    event.returnValue = true;
  }
});
render();
