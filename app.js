'use strict';
/* TerminalForge renderer by A.R.J. All dynamic text is inserted with
   textContent; no HTML injection surface. Numbers use en-US formatting. */
const api = window.terminalForge;
const $ = id => document.getElementById(id);
const fmt = n => Number(n || 0).toLocaleString('en-US');
const VIEWS = ['overview', 'terminals', 'profiles', 'aliases', 'prompts', 'history',
  'environment', 'appearance', 'guide', 'settings', 'pro'];

let currentView = 'overview';
let viewStack = [];
let detectData = null;
let catalog = { prompts: [], schemes: [], fonts: [], profileFiles: [] };
let settings = { reducedMotion: false, defaultProfile: '.bashrc', fontSize: 15 };
let aliasData = [];
let selectedScheme = null;
let pendingPlan = null; // {token, kind: 'edit'|'clear', phrase}
let toastTimer = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

function toast(message) {
  const t = $('toast');
  t.textContent = message;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4200);
}

function showView(view, push) {
  if (!VIEWS.includes(view)) return;
  if (push && view !== currentView) viewStack.push(currentView);
  currentView = view;
  for (const v of VIEWS) $('view-' + v).hidden = v !== view;
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
  $('backBtn').disabled = viewStack.length === 0;
  closeDrawer();
  if (view === 'history') loadHistory();
  if (view === 'profiles') loadProfile();
  if (view === 'aliases') loadAliases();
}

function openDrawer() {
  $('drawer').hidden = false;
  $('scrim').hidden = false;
  $('hamburger').setAttribute('aria-expanded', 'true');
  $('drawerClose').focus();
}
function closeDrawer() {
  if ($('drawer').hidden) return;
  $('drawer').hidden = true;
  $('scrim').hidden = true;
  $('hamburger').setAttribute('aria-expanded', 'false');
}

function card(label, value, sub) {
  const c = el('div', 'card');
  c.appendChild(el('div', 'label', label));
  c.appendChild(el('div', 'value', value));
  c.appendChild(el('div', 'sub', sub));
  return c;
}

function listRow(title, detail, pillText, pillClass) {
  const row = el('div', 'list-row');
  const grow = el('div', 'grow');
  grow.appendChild(el('strong', '', title));
  if (detail) grow.appendChild(el('div', 'muted small addr', detail));
  row.appendChild(grow);
  if (pillText) row.appendChild(el('span', 'pill ' + (pillClass || ''), pillText));
  return row;
}

function renderDetect() {
  if (!detectData) return;
  const d = detectData;
  const shellsFound = d.shells.filter(s => s.installed);
  const termsFound = d.terminals.filter(t => t.installed);
  const profilesFound = d.profiles.filter(p => p.exists);
  const cards = $('statCards');
  clear(cards);
  cards.appendChild(card('Current shell', (d.currentShell || 'unknown').split('/').pop() || 'unknown',
    d.currentShell || 'SHELL is not set'));
  cards.appendChild(card('Terminal type', d.currentTerm || 'unknown', 'TERM environment variable'));
  cards.appendChild(card('Shells found', fmt(shellsFound.length) + ' / ' + fmt(d.shells.length),
    shellsFound.map(s => s.name).join(', ') || 'none found'));
  cards.appendChild(card('Terminals found', fmt(termsFound.length) + ' / ' + fmt(d.terminals.length),
    termsFound.map(t => t.label).join(', ') || 'none found'));
  cards.appendChild(card('Profile files', fmt(profilesFound.length) + ' / ' + fmt(d.profiles.length),
    profilesFound.map(p => p.name).join(', ') || 'none exist yet'));

  const shellSummary = $('shellSummary');
  clear(shellSummary);
  if (!shellsFound.length) shellSummary.appendChild(el('p', 'muted', 'No known shells found on PATH.'));
  for (const s of shellsFound) {
    shellSummary.appendChild(listRow(s.name, s.version || s.path, 'installed', 'up'));
  }

  const profileSummary = $('profileSummary');
  clear(profileSummary);
  for (const p of d.profiles) {
    profileSummary.appendChild(listRow(p.name,
      p.blocked || (p.exists ? fmt(p.size) + ' bytes' : 'does not exist'),
      p.blocked ? 'blocked' : (p.exists ? 'exists' : 'missing'),
      p.blocked ? 'down' : (p.exists ? 'up' : '')));
  }

  const shellList = $('shellList');
  clear(shellList);
  for (const s of d.shells) {
    shellList.appendChild(listRow(s.name,
      s.installed ? (s.path + (s.version ? ' — ' + s.version : '')) : 'not found on PATH',
      s.installed ? 'installed' : 'not found', s.installed ? 'up' : ''));
  }
  $('shellCount').textContent = fmt(shellsFound.length) + ' of ' + fmt(d.shells.length) + ' found';

  const termList = $('termList');
  clear(termList);
  for (const t of d.terminals) {
    termList.appendChild(listRow(t.label + ' (' + t.name + ')',
      t.installed ? (t.path + (t.version ? ' — ' + t.version : '')) : 'not found on PATH',
      t.installed ? 'installed' : 'not found', t.installed ? 'up' : ''));
  }
  $('termCount').textContent = fmt(termsFound.length) + ' of ' + fmt(d.terminals.length) + ' found';

  const etc = $('etcShells');
  clear(etc);
  if (!d.etcShells.length) {
    etc.appendChild(el('p', 'muted', '/etc/shells could not be read or lists no shells.'));
  }
  for (const s of d.etcShells) etc.appendChild(listRow(s, '', '', ''));
  if (d.etcShellsTruncated) etc.appendChild(el('p', 'muted small',
    'Showing first ' + fmt(d.etcShells.length) + ' of ' + fmt(d.etcShellsTotal) + ' shells (list truncated).'));

  const env = d.environment;
  const envSummary = $('envSummary');
  clear(envSummary);
  const dl = el('dl', 'kv');
  for (const item of env.shown) {
    dl.appendChild(el('dt', '', item.name));
    dl.appendChild(el('dd', 'addr', item.value + (item.truncated ? ' … (truncated)' : '')));
  }
  envSummary.appendChild(dl);
  envSummary.appendChild(el('p', 'muted small',
    fmt(env.totalVariables) + ' variables in total; ' + fmt(env.hiddenSecretLike) +
    ' secret-looking variables hidden.'));
  const pathList = $('pathList');
  clear(pathList);
  if (!env.pathEntries.length) pathList.appendChild(el('p', 'muted', 'PATH is empty.'));
  env.pathEntries.forEach((entry, i) => {
    pathList.appendChild(listRow(fmt(i + 1) + '. ' + entry, '', '', ''));
  });
  if (env.pathTruncated) pathList.appendChild(el('p', 'muted small',
    'Showing first ' + fmt(env.pathEntries.length) + ' of ' + fmt(env.pathTotal) + ' PATH entries (list truncated).'));
}

async function loadProfile() {
  const file = $('profileSelect').value;
  const result = await api.profileView(file);
  const errorBox = $('profileError');
  clear(errorBox);
  if (!result.ok) {
    errorBox.appendChild(el('p', 'error', result.error));
    $('profileText').textContent = '';
    $('profileMeta').textContent = '';
    clear($('envLines'));
    return;
  }
  $('profileMeta').textContent = result.exists
    ? fmt(result.size) + ' bytes · ' + fmt(result.lineCount) + ' lines'
    : 'does not exist yet';
  $('profileText').textContent = result.exists
    ? result.text + (result.truncated ? '\n… (view truncated; file is larger)' : '')
    : '(file does not exist yet — adding an alias or environment line will create it)';
  const envLines = $('envLines');
  clear(envLines);
  if (!result.envLines.length) {
    envLines.appendChild(el('p', 'muted', 'No environment assignments parsed in this file.'));
  }
  for (const item of result.envLines) {
    envLines.appendChild(listRow(item.name + ' = ' + item.value,
      'line ' + fmt(item.lineNumber), item.secret ? 'hidden' : '', item.secret ? 'down' : ''));
  }
}

function renderAliases() {
  const query = $('aliasSearch').value.trim().toLowerCase();
  const list = $('aliasList');
  clear(list);
  const shown = aliasData.filter(a =>
    !query || a.name.toLowerCase().includes(query) || a.command.toLowerCase().includes(query));
  $('aliasCount').textContent = fmt(shown.length) + ' of ' + fmt(aliasData.length) + ' aliases';
  if (!shown.length) {
    list.appendChild(el('p', 'muted', aliasData.length
      ? 'No aliases match your search.' : 'No aliases parsed in this file yet.'));
  }
  for (const a of shown) {
    const row = el('div', 'list-row');
    const grow = el('div', 'grow');
    grow.appendChild(el('strong', '', a.name));
    grow.appendChild(el('div', 'muted small addr', a.command + '  (line ' + fmt(a.lineNumber) + ')'));
    row.appendChild(grow);
    const remove = el('button', 'btn danger small', 'Remove');
    remove.setAttribute('aria-label', 'Remove alias ' + a.name);
    remove.addEventListener('click', () =>
      planEdit($('aliasProfile').value, { kind: 'alias-remove', name: a.name },
        'Remove alias "' + a.name + '"'));
    row.appendChild(remove);
    list.appendChild(row);
  }
}

async function loadAliases() {
  const file = $('aliasProfile').value;
  const result = await api.profileView(file);
  if (!result.ok) {
    aliasData = [];
    const list = $('aliasList');
    clear(list);
    list.appendChild(el('p', 'error', result.error));
    $('aliasCount').textContent = '';
    return;
  }
  aliasData = result.aliases;
  renderAliases();
}

function openModal(title, plan, kind) {
  pendingPlan = { token: plan.token, kind, phrase: plan.confirmPhrase };
  $('modalTitle').textContent = title;
  const body = $('modalBody');
  clear(body);
  body.appendChild(el('p', '', 'File: ~/' + plan.file));
  const diff = el('pre', 'code wrap');
  const lines = [];
  for (const removed of plan.removed || []) lines.push('- ' + removed);
  for (const added of plan.added || []) lines.push('+ ' + added);
  if (kind === 'clear') {
    lines.push('- ' + fmt(plan.entries) + ' history entries (' + fmt(plan.size) + ' bytes) will be removed');
  }
  diff.textContent = lines.join('\n') || '(no line changes)';
  body.appendChild(diff);
  body.appendChild(el('p', 'muted small', plan.note || ''));
  body.appendChild(el('p', '', 'Type ' + plan.confirmPhrase + ' exactly, then press Apply change.'));
  const input = $('modalConfirm');
  input.value = '';
  input.placeholder = plan.confirmPhrase;
  $('modalWrap').hidden = false;
  input.focus();
}

function closeModal() {
  $('modalWrap').hidden = true;
  pendingPlan = null;
}

async function planEdit(file, edit, title) {
  const plan = await api.planEdit(file, edit);
  if (!plan.ok) { toast(plan.error); return; }
  openModal(title, plan, 'edit');
}

async function applyPending() {
  if (!pendingPlan) return;
  const confirm = $('modalConfirm').value;
  const result = pendingPlan.kind === 'clear'
    ? await api.applyClearHistory(pendingPlan.token, confirm)
    : await api.applyEdit(pendingPlan.token, confirm);
  if (!result.ok) { toast(result.error); return; }
  closeModal();
  toast('Done. ' + (result.backupPath
    ? 'Backup written to ' + result.backupPath.split('/').pop() + '.'
    : 'File created.'));
  detectData = await api.detect();
  renderDetect();
  if (currentView === 'profiles') loadProfile();
  if (currentView === 'aliases') loadAliases();
  if (currentView === 'history') loadHistory();
}

function renderPrompts() {
  const list = $('promptList');
  clear(list);
  for (const preset of catalog.prompts) {
    const row = el('div', 'list-row');
    const grow = el('div', 'grow');
    grow.appendChild(el('strong', '', preset.name));
    const mock = el('div', 'term-mock', preset.preview + 'ls -la');
    mock.style.background = '#0a0a0c';
    mock.style.color = '#f2e9d8';
    mock.style.margin = '8px 0';
    grow.appendChild(mock);
    grow.appendChild(el('div', 'muted small addr',
      (preset.shell === 'zsh' ? 'PROMPT=' : 'PS1=') + "'" + preset.ps1 + "'"));
    row.appendChild(grow);
    const copy = el('button', 'btn ghost small', 'Copy PS1');
    copy.setAttribute('aria-label', 'Copy prompt preset ' + preset.name);
    copy.addEventListener('click', async () => {
      const result = await api.copy(
        (preset.shell === 'zsh' ? 'PROMPT=' : 'PS1=') + "'" + preset.ps1 + "'");
      toast(result.ok ? 'Prompt copied to clipboard.' : result.error);
    });
    row.appendChild(copy);
    list.appendChild(row);
  }
}

async function loadHistory() {
  const result = await api.history();
  const body = $('historyBody');
  clear(body);
  if (!result.ok) { body.appendChild(el('p', 'error', result.error || 'History unavailable.')); return; }
  for (const report of result.reports) {
    const panel = el('div', 'panel');
    const head = el('div', 'panel-head');
    head.appendChild(el('h2', '', '~/' + report.name));
    if (report.exists && report.stats) {
      const clearBtn = el('button', 'btn danger small', 'Clear history…');
      clearBtn.setAttribute('aria-label', 'Clear ' + report.name);
      clearBtn.addEventListener('click', async () => {
        const plan = await api.planClearHistory(report.name);
        if (!plan.ok) { toast(plan.error); return; }
        openModal('Clear ' + report.name, plan, 'clear');
      });
      head.appendChild(clearBtn);
    }
    panel.appendChild(head);
    if (report.error) {
      panel.appendChild(el('p', 'error', report.error));
    } else if (!report.exists) {
      panel.appendChild(el('p', 'muted', 'This history file does not exist.'));
    } else {
      const s = report.stats;
      panel.appendChild(el('p', '',
        fmt(s.total) + ' entries · ' + fmt(s.unique) + ' unique commands · ' +
        fmt(s.distinctCommands) + ' distinct programs · average length ' +
        Number(s.averageLength).toLocaleString('en-US') + ' characters · longest ' +
        fmt(s.longestLength) + ' characters · file size ' + fmt(report.size) + ' bytes' +
        (s.truncated ? ' · statistics truncated to the first ' + fmt(s.totalLines) + ' lines scanned' : '')));
      const max = s.top.length ? s.top[0].count : 1;
      for (const item of s.top) {
        const row = el('div', 'bar-row');
        row.appendChild(el('span', 'cmd', item.command));
        const bar = el('div', 'bar');
        const fill = el('i');
        fill.style.width = Math.max(2, Math.round((item.count / max) * 100)) + '%';
        bar.appendChild(fill);
        row.appendChild(bar);
        row.appendChild(el('span', '', fmt(item.count)));
        panel.appendChild(row);
      }
      if (!s.top.length) panel.appendChild(el('p', 'muted', 'No commands recorded yet.'));
    }
    body.appendChild(panel);
  }
}

function renderAppearance() {
  const fontSelect = $('fontSelect');
  if (!fontSelect.options.length) {
    for (const font of catalog.fonts) {
      const option = el('option', '', font);
      option.value = font;
      fontSelect.appendChild(option);
    }
    const generic = el('option', '', 'System monospace');
    generic.value = 'monospace';
    fontSelect.appendChild(generic);
  }
  const grid = $('schemeGrid');
  clear(grid);
  for (const scheme of catalog.schemes) {
    const cardEl = el('div', 'scheme-card' +
      (selectedScheme && selectedScheme.id === scheme.id ? ' selected' : ''));
    cardEl.appendChild(el('strong', '', scheme.name));
    const swatches = el('div', 'swatches');
    for (const colour of [scheme.background, scheme.foreground, scheme.cursor, ...scheme.ansi]) {
      const sw = el('span', 'swatch');
      sw.style.background = colour;
      sw.title = colour;
      swatches.appendChild(sw);
    }
    cardEl.appendChild(swatches);
    cardEl.appendChild(el('div', 'muted small addr',
      'Background ' + scheme.background + ' · Foreground ' + scheme.foreground +
      ' · Cursor ' + scheme.cursor));
    const row = el('div', 'row-gap wrap');
    const preview = el('button', 'btn ghost small', 'Preview');
    preview.setAttribute('aria-label', 'Preview colour scheme ' + scheme.name);
    preview.addEventListener('click', () => { selectedScheme = scheme; renderAppearance(); });
    const copy = el('button', 'btn ghost small', 'Copy colours');
    copy.setAttribute('aria-label', 'Copy colour scheme ' + scheme.name);
    copy.addEventListener('click', async () => {
      const text = scheme.name + '\nbackground: ' + scheme.background +
        '\nforeground: ' + scheme.foreground + '\ncursor: ' + scheme.cursor +
        '\nansi: ' + scheme.ansi.join(' ');
      const result = await api.copy(text);
      toast(result.ok ? 'Colour scheme copied to clipboard.' : result.error);
    });
    row.appendChild(preview);
    row.appendChild(copy);
    cardEl.appendChild(row);
    grid.appendChild(cardEl);
  }
  updateTermMock();
}

function updateTermMock() {
  const scheme = selectedScheme || catalog.schemes[0];
  if (!scheme) return;
  const mock = $('termMock');
  const font = $('fontSelect').value || 'monospace';
  const size = Number($('fontSize').value) || settings.fontSize || 15;
  $('fontSizeVal').textContent = fmt(size) + 'px';
  mock.style.background = scheme.background;
  mock.style.color = scheme.foreground;
  mock.style.fontFamily = "'" + font + "', monospace";
  mock.style.fontSize = size + 'px';
  mock.textContent =
    'user@host:~/projects$ ls -la\n' +
    'drwxr-xr-x  2 user user 4096 Dec 16 14:05 src\n' +
    '-rw-r--r--  1 user user  512 Dec 16 14:05 README.md\n' +
    'user@host:~/projects$ echo "Forge Gold 0123456789"\n' +
    'Forge Gold 0123456789\n' +
    'user@host:~/projects$ ';
  let available = null;
  try {
    available = font !== 'monospace' && document.fonts &&
      document.fonts.check(size + 'px "' + font + '"');
  } catch { available = null; }
  $('fontNote').textContent = font === 'monospace'
    ? 'Using your system monospace font.'
    : (available
      ? font + ' appears to be available on this system.'
      : font + ' was not detected; the preview falls back to your system monospace font. ' +
        'Font detection is approximate.');
}

function renderGuide() {
  const body = $('guideBody');
  clear(body);
  for (const item of window.TF_GUIDE || []) {
    const div = el('div', 'guide-item');
    div.appendChild(el('h3', '', item.title));
    div.appendChild(el('p', '', item.body));
    body.appendChild(div);
  }
}

function fillProfileSelects() {
  for (const id of ['profileSelect', 'aliasProfile', 'optProfile']) {
    const select = $(id);
    clear(select);
    for (const file of catalog.profileFiles) {
      const option = el('option', '', '~/' + file);
      option.value = file;
      select.appendChild(option);
    }
    select.value = settings.defaultProfile;
  }
}

async function refreshAll() {
  detectData = await api.detect();
  renderDetect();
  if (currentView === 'profiles') loadProfile();
  if (currentView === 'aliases') loadAliases();
  if (currentView === 'history') loadHistory();
}

async function init() {
  settings = await api.settingsGet();
  catalog = await api.catalog();
  selectedScheme = catalog.schemes[0] || null;
  document.body.classList.toggle('reduced-motion', settings.reducedMotion === true);
  $('optMotion').checked = settings.reducedMotion === true;
  fillProfileSelects();
  $('fontSize').value = settings.fontSize || 15;
  renderGuide();
  renderPrompts();
  renderAppearance();
  await refreshAll();
  showView('overview', false);
}

$('hamburger').addEventListener('click', openDrawer);
$('drawerClose').addEventListener('click', closeDrawer);
$('scrim').addEventListener('click', closeDrawer);
$('backBtn').addEventListener('click', () => {
  const previous = viewStack.pop();
  if (previous) showView(previous, false);
});
document.querySelectorAll('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => showView(btn.dataset.view, true));
});
document.querySelectorAll('[data-goto]').forEach(btn => {
  btn.addEventListener('click', () => showView(btn.dataset.goto, true));
});
$('refreshBtn').addEventListener('click', async () => {
  await refreshAll();
  toast('Refreshed.');
});
$('profileSelect').addEventListener('change', loadProfile);
$('profileReload').addEventListener('click', loadProfile);
$('aliasProfile').addEventListener('change', loadAliases);
$('aliasSearch').addEventListener('input', renderAliases);
$('aliasPlanBtn').addEventListener('click', () =>
  planEdit($('aliasProfile').value,
    { kind: 'alias-add', name: $('aliasName').value, command: $('aliasCommand').value },
    'Add alias'));
$('envPlanBtn').addEventListener('click', () =>
  planEdit($('profileSelect').value,
    { kind: 'env-set', name: $('envName').value, value: $('envValue').value },
    'Set environment line'));
$('modalCancel').addEventListener('click', closeModal);
$('modalApply').addEventListener('click', applyPending);
$('modalConfirm').addEventListener('keydown', e => {
  if (e.key === 'Enter') applyPending();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeModal(); closeDrawer(); }
});
$('fontSelect').addEventListener('change', updateTermMock);
$('fontSize').addEventListener('input', updateTermMock);
$('saveSettings').addEventListener('click', async () => {
  settings = await api.settingsSet({
    reducedMotion: $('optMotion').checked,
    defaultProfile: $('optProfile').value,
    fontSize: Number($('fontSize').value) || 15,
  });
  document.body.classList.toggle('reduced-motion', settings.reducedMotion === true);
  $('settingsMsg').textContent = 'Settings saved.';
  toast('Settings saved.');
});
$('githubBtn').addEventListener('click', () => api.openGithub());

init().catch(error => {
  toast('TerminalForge could not load: ' + (error && error.message ? error.message : 'unknown error'));
});

/* Back/close law (2026-12-17): report unsaved/running state to the
   main process, which asks Stay/Exit before the window closes. */
window.__arjCloseState = () => {
  const details = [];
  if (['envName', 'envValue', 'aliasName', 'aliasCommand'].some(id => $(id).value.trim()))
    details.push('Unsaved alias or environment-line text will be lost.');
  if (pendingPlan || !$('modalWrap').hidden)
    details.push('A previewed change has not been applied; exiting discards that preview and writes nothing.');
  if ($('optMotion').checked !== !!settings.reducedMotion ||
      $('optProfile').value !== settings.defaultProfile ||
      Number($('fontSize').value) !== Number(settings.fontSize))
    details.push('Settings changes have not been saved.');
  return { dirty: details.length > 0, running: false, detail: details.join(' ') };
};
