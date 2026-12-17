'use strict';
/* TerminalForge UI smoke by A.R.J: renders every view at 1180/760/420px with
   hostile seeded data, checks horizontal overflow (including large font),
   hamburger/Back/Close navigation, alias plan-confirm-cancel flow, history,
   guide, appearance, and reduced motion.
   Run: xvfb-run -a npx electron tools/ui-smoke.js */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const sleep = ms => new Promise(r => setTimeout(r, ms));
let failures = 0;
let checks = 0;
function check(name, cond, detail = '') {
  checks++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) failures++;
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1180, height: 860, show: true,
    webPreferences: {
      preload: path.join(__dirname, 'ui-stub-preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await sleep(900);
  const js = code => win.webContents.executeJavaScript(code);

  check('overview renders shell and counts',
    await js(`document.body.textContent.includes('Current shell') &&
              document.body.innerText.includes('bash')`));
  check('no script injection from hostile alias/history data',
    await js(`!document.querySelector('main script')`));

  // Visual overflow audit (2026-12-17): every view at 800x600,
  // 1024x768 and 1280x800, each also with a 22px root font, on hostile
  // seeded data. Asserts no document horizontal scroll, no visible box
  // past the viewport, no overflowing text container (ellipsis/scroll
  // wrappers allowed), big numbers inside their cards. Failure
  // screenshots go to OVERFLOW_SHOT_DIR or
  // ../../desktop-overflow-audit-2026-12-17-shots/terminalforge.
  const PROBE = "function overflowProbe() {\n  const vw = document.documentElement.clientWidth;\n  const violations = [];\n  let minFont = 999;\n  const docOverflow = Math.max(document.documentElement.scrollWidth,\n    document.body ? document.body.scrollWidth : 0) - vw;\n  if (docOverflow > 1) violations.push({ type: 'document', detail: docOverflow + 'px' });\n  const drawer = document.querySelector('#drawer, .drawer');\n  let drawerVisible = false;\n  if (drawer && !drawer.hidden) {\n    const dr = drawer.getBoundingClientRect();\n    drawerVisible = dr.right > 1 && dr.left < vw - 1 &&\n      (vw > 900 || drawer.classList.contains('open') || drawer.id !== 'drawer');\n  }\n  const sel = el => el.tagName.toLowerCase() +\n    (el.id ? '#' + el.id : '') +\n    (el.className && typeof el.className === 'string'\n      ? '.' + el.className.trim().split(/\\s+/).join('.') : '');\n  const inScrollWrap = el => {\n    let p = el.parentElement;\n    while (p && p !== document.body) {\n      const ox = getComputedStyle(p).overflowX;\n      // The main content scroller does not excuse overflow; only a\n      // deliberate inner wrapper (table wrap, code block, modal) does.\n      if ((ox === 'auto' || ox === 'scroll') &&\n          !/^(HTML|BODY|MAIN|SECTION)$/.test(p.tagName) && p.id !== 'content') return true;\n      p = p.parentElement;\n    }\n    return false;\n  };\n  const containerSel = '.card,.panel,.modal,.device-card,.danger-box,.alert,.banner,' +\n    '.font-row,.preset-card,.hero,.stat-card';\n  for (const el of document.querySelectorAll('body *')) {\n    const cs = getComputedStyle(el);\n    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;\n    if (el.classList && el.classList.contains('sr')) continue;\n    if (!drawerVisible && drawer && drawer.contains(el)) continue;\n    if (el.id === 'scrim' || el.classList.contains('scrim')) continue;\n    const r = el.getBoundingClientRect();\n    if (!r.width && !r.height) continue;\n    const directText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());\n    if (directText) {\n      const fs = parseFloat(cs.fontSize);\n      if (fs && fs < minFont) minFont = fs;\n    }\n    const scrolled = inScrollWrap(el);\n    if (!scrolled && r.width > 0 && (r.right > vw + 1 || r.left < -1)) {\n      violations.push({ type: 'bbox-beyond-viewport', el: sel(el),\n        detail: 'left ' + Math.round(r.left) + ' right ' + Math.round(r.right) + ' vw ' + vw,\n        text: (el.textContent || '').trim().slice(0, 80) });\n    }\n    const textCandidate = directText &&\n      (el.children.length === 0 ||\n       /^(BUTTON|TD|TH|LI|P|SPAN|LABEL|H1|H2|H3|H4|DD|DT|A|STRONG|SMALL|SUMMARY)$/.test(el.tagName));\n    if ((textCandidate || el.matches(containerSel)) &&\n        cs.overflowX === 'visible' && cs.textOverflow !== 'ellipsis' &&\n        el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {\n      violations.push({ type: 'text-overflow', el: sel(el),\n        detail: 'scrollWidth ' + el.scrollWidth + ' > clientWidth ' + el.clientWidth,\n        text: (el.textContent || '').trim().slice(0, 80) });\n    }\n  }\n  for (const el of document.querySelectorAll('.big,.stat,.value,.size,.shield,.score')) {\n    const cs = getComputedStyle(el);\n    if (cs.display === 'none' || cs.visibility === 'hidden') continue;\n    const card = el.closest('.card,.panel,.device-card');\n    if (!card) continue;\n    const r = el.getBoundingClientRect();\n    const cr = card.getBoundingClientRect();\n    if (!r.width) continue;\n    if (r.left < cr.left - 1 || r.right > cr.right + 1) {\n      violations.push({ type: 'big-number-outside-card', el: sel(el),\n        detail: 'left ' + Math.round(r.left) + ' right ' + Math.round(r.right) +\n          ' card ' + Math.round(cr.left) + '..' + Math.round(cr.right),\n        text: (el.textContent || '').trim().slice(0, 80) });\n    }\n  }\n  const seen = new Set();\n  const unique = violations.filter(v => {\n    const k = v.type + '|' + (v.el || '') + '|' + (v.text || '');\n    if (seen.has(k)) return false;\n    seen.add(k); return true;\n  });\n  return { vw, docOverflow, minFont: minFont === 999 ? null : minFont,\n    violations: unique.slice(0, 30), total: unique.length };\n}\n";
  const shotDir = process.env.OVERFLOW_SHOT_DIR || path.join(__dirname, '..', '..',
    'desktop-overflow-audit-2026-12-17-shots', 'terminalforge');
  async function auditOverflow(label) {
    await sleep(220);
    const res = await js('(' + PROBE + ')()');
    const ok = res.docOverflow <= 1 && res.total === 0;
    check('no overflow ' + label, ok,
      ok ? 'min font ' + res.minFont + 'px'
         : res.violations.map(v => v.type + ' ' + (v.el || '') + ' ' + v.detail +
             (v.text ? ' "' + v.text.replace(/\s+/g, ' ') + '"' : '')).join(' | '));
    if (!ok) {
      fs.mkdirSync(shotDir, { recursive: true });
      const file = path.join(shotDir,
        label.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.png');
      fs.writeFileSync(file, (await win.capturePage()).toPNG());
      console.log('      screenshot: ' + file);
    }
  }
  const views = ['overview', 'terminals', 'profiles', 'aliases', 'prompts', 'history',
    'environment', 'appearance', 'guide', 'settings', 'pro'];
  for (const rootFont of ['', '22px']) {
    for (const [w, h] of [[800, 600], [1024, 768], [1280, 800]]) {
      win.setSize(w, h);
      await sleep(200);
      await js("document.documentElement.style.fontSize = '" + rootFont + "'");
      for (const v of views) {
        await js(`document.querySelector('[data-view="${v}"]')?.click()`);
        await auditOverflow(v + ' @' + w + 'x' + h + (rootFont ? ' root22' : ''));
      }
    }
  }
  // Retained phone-size document check from the original smoke.
  win.setSize(420, 850);
  await sleep(220);
  await js(`document.documentElement.style.fontSize = ''`);
  for (const v of views) {
    await js(`document.querySelector('[data-view="${v}"]')?.click()`);
    await sleep(140);
    const overflow = await js(
      `Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) -
       document.documentElement.clientWidth`);
    check(`no horizontal overflow ${v} @420px`, overflow <= 1, `overflow ${overflow}px`);
  }
  // Worst case for interactive states: smallest window, largest root font.
  win.setSize(800, 600);
  await sleep(200);
  await js(`document.documentElement.style.fontSize = '22px'`);
  await js(`document.querySelector('[data-view="aliases"]').click()`);
  await sleep(400);
  await js(`document.querySelector('#aliasName').value='gp';
            document.querySelector('#aliasCommand').value='git pull';
            document.querySelector('#aliasPlanBtn').click()`);
  await auditOverflow('alias-plan-modal @800x600 root22');
  await js(`document.querySelector('#modalCancel').click()`);
  await sleep(200);

  await js(`document.documentElement.style.fontSize = ''`);
  win.setSize(1180, 860);
  await sleep(250);

  // Terminals view.
  await js(`document.querySelector('[data-view="terminals"]').click()`);
  await sleep(250);
  check('terminals render versions and not-found',
    await js(`document.body.innerText.includes('GNU bash') &&
              document.body.innerText.includes('GNOME Terminal 3.52.0') &&
              document.body.innerText.includes('not found')`));

  // Profiles view: hostile content escaped as text.
  await js(`document.querySelector('[data-view="profiles"]').click()`);
  await sleep(300);
  check('profile text renders escaped hostile line',
    await js(`document.querySelector('#profileText').textContent.includes('<script>alert(1)</script>') &&
              !document.querySelector('#view-profiles script')`));
  check('env lines render', await js(`document.body.innerText.includes('EDITOR = nano')`));

  // Aliases: list, search, plan modal, cancel, wrong confirm, apply.
  await js(`document.querySelector('[data-view="aliases"]').click()`);
  await sleep(300);
  check('aliases render', await js(`document.body.innerText.includes('ls -la')`));
  await js(`const s=document.querySelector('#aliasSearch'); s.value='evil';
            s.dispatchEvent(new Event('input',{bubbles:true}))`);
  await sleep(200);
  check('alias search filters',
    await js(`document.querySelector('#aliasCount').textContent.includes('1 of 3')`));
  await js(`const s2=document.querySelector('#aliasSearch'); s2.value='';
            s2.dispatchEvent(new Event('input',{bubbles:true}))`);
  await js(`document.querySelector('#aliasName').value='gp';
            document.querySelector('#aliasCommand').value='git pull';
            document.querySelector('#aliasPlanBtn').click()`);
  await sleep(300);
  check('plan modal shows exact preview and phrase',
    await js(`!document.querySelector('#modalWrap').hidden &&
              document.querySelector('#modalBody').innerText.includes("alias ll='ls -la'") &&
              document.querySelector('#modalBody').innerText.includes('APPLY')`));
  await js(`document.querySelector('#modalCancel').click()`);
  await sleep(150);
  check('modal cancel closes without applying',
    await js(`document.querySelector('#modalWrap').hidden`));
  await js(`document.querySelector('#aliasPlanBtn').click()`);
  await sleep(300);
  await js(`document.querySelector('#modalConfirm').value='yes';
            document.querySelector('#modalApply').click()`);
  await sleep(300);
  check('wrong confirmation keeps modal open with error toast',
    await js(`!document.querySelector('#modalWrap').hidden &&
              document.querySelector('#toast').textContent.includes('APPLY')`));
  await js(`document.querySelector('#modalConfirm').value='APPLY';
            document.querySelector('#modalApply').click()`);
  await sleep(400);
  check('correct confirmation applies and reports backup',
    await js(`document.querySelector('#modalWrap').hidden &&
              document.querySelector('#toast').textContent.includes('Backup written')`));

  // Hostile alias name rejected in UI.
  await js(`document.querySelector('#aliasName').value='x; rm -rf ~';
            document.querySelector('#aliasPlanBtn').click()`);
  await sleep(300);
  check('hostile alias name rejected in UI',
    await js(`document.querySelector('#modalWrap').hidden &&
              document.querySelector('#toast').textContent.includes('not allowed')`));

  // Prompts + copy.
  await js(`document.querySelector('[data-view="prompts"]').click()`);
  await sleep(250);
  check('prompt presets render preview and PS1',
    await js(`document.body.innerText.includes('Forge Gold') &&
              document.body.innerText.includes('PS1=')`));

  // History stats + clear flow cancel.
  await js(`document.querySelector('[data-view="history"]').click()`);
  await sleep(400);
  check('history stats render with en-US numbers',
    await js(`document.body.innerText.includes('123,456,789 entries') &&
              document.body.innerText.includes('git')`));
  await js(`[...document.querySelectorAll('#historyBody button')]
              .find(b => b.textContent.includes('Clear history')).click()`);
  await sleep(300);
  check('clear history modal requires exact phrase',
    await js(`!document.querySelector('#modalWrap').hidden &&
              document.querySelector('#modalBody').innerText.includes('CLEAR HISTORY')`));
  await js(`document.querySelector('#modalCancel').click()`);
  await sleep(150);

  // Environment hides secrets note.
  await js(`document.querySelector('[data-view="environment"]').click()`);
  await sleep(250);
  check('environment renders allowlist and hidden count',
    await js(`document.body.innerText.includes('/bin/bash') &&
              document.body.innerText.includes('1,234,567 secret-looking')`));

  // Appearance: scheme preview + font size.
  await js(`document.querySelector('[data-view="appearance"]').click()`);
  await sleep(300);
  check('appearance renders mock and schemes',
    await js(`document.querySelector('#termMock').textContent.includes('ls -la') &&
              document.body.innerText.includes('Forge Ember')`));
  await js(`const r=document.querySelector('#fontSize'); r.value='20';
            r.dispatchEvent(new Event('input',{bubbles:true}))`);
  await sleep(150);
  check('font size slider updates preview',
    await js(`document.querySelector('#fontSizeVal').textContent === '20px'`));

  // Guide loads completely.
  await js(`document.querySelector('[data-view="guide"]').click()`);
  await sleep(250);
  check('guide loads all sections',
    await js(`document.querySelectorAll('.guide-item').length >= 16 &&
              document.body.innerText.includes('Troubleshooting') &&
              document.body.innerText.includes('Data safety')`));

  // Hamburger, drawer Close, Back at phone size.
  win.setSize(420, 850);
  await sleep(250);
  await js(`document.querySelector('#hamburger').click()`);
  await sleep(200);
  check('hamburger opens drawer',
    await js(`!document.querySelector('#drawer').hidden &&
              document.querySelector('#hamburger').getAttribute('aria-expanded') === 'true'`));
  await js(`document.querySelector('#drawerClose').click()`);
  await sleep(150);
  check('drawer Close closes drawer', await js(`document.querySelector('#drawer').hidden`));
  await js(`document.querySelector('[data-view="overview"]').click()`);
  await sleep(200);
  check('Back button enabled after navigation',
    await js(`!document.querySelector('#backBtn').disabled`));
  await js(`document.querySelector('#backBtn').click()`);
  await sleep(250);
  check('Back returns to previous view',
    await js(`!document.querySelector('#view-guide').hidden ||
              !document.querySelector('#view-appearance').hidden ||
              document.querySelector('#view-overview').hidden`));

  // Reduced motion setting.
  await js(`document.querySelector('[data-view="settings"]').click()`);
  await sleep(250);
  await js(`document.querySelector('#optMotion').checked = true;
            document.querySelector('#saveSettings').click()`);
  await sleep(300);
  check('reduced motion applies body class',
    await js(`document.body.classList.contains('reduced-motion')`));

  // Pro placeholder honesty.
  await js(`document.querySelector('[data-view="pro"]').click()`);
  await sleep(200);
  check('pro section is placeholder only',
    await js(`document.body.innerText.includes('no checkout') &&
              document.body.innerText.includes('no wallet address')`));

  console.log(`\nUI smoke: ${checks - failures}/${checks} checks passed`);
  app.exit(failures ? 1 : 0);
}).catch(error => {
  console.error('UI smoke crashed:', error);
  app.exit(1);
});
