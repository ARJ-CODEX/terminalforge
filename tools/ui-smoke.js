'use strict';
/* TerminalForge UI smoke by A.R.J: renders every view at 1180/760/420px with
   hostile seeded data, checks horizontal overflow (including large font),
   hamburger/Back/Close navigation, alias plan-confirm-cancel flow, history,
   guide, appearance, and reduced motion.
   Run: xvfb-run -a npx electron tools/ui-smoke.js */
const { app, BrowserWindow } = require('electron');
const path = require('path');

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

  const views = ['overview', 'terminals', 'profiles', 'aliases', 'prompts', 'history',
    'environment', 'appearance', 'guide', 'settings', 'pro'];
  for (const [w, h] of [[1180, 860], [760, 900], [420, 850]]) {
    win.setSize(w, h);
    await sleep(220);
    for (const v of views) {
      await js(`document.querySelector('[data-view="${v}"]')?.click()`);
      await sleep(160);
      const overflow = await js(
        `Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) -
         document.documentElement.clientWidth`);
      check(`no horizontal overflow ${v} @${w}px`, overflow <= 1, `overflow ${overflow}px`);
    }
  }
  win.setSize(420, 850);
  await sleep(220);
  await js(`document.documentElement.style.fontSize = '22px'`);
  for (const v of views) {
    await js(`document.querySelector('[data-view="${v}"]')?.click()`);
    await sleep(140);
    const overflow = await js(
      `Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) -
       document.documentElement.clientWidth`);
    check(`no horizontal overflow ${v} @420px large font`, overflow <= 1, `overflow ${overflow}px`);
  }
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
    await js(`document.querySelector('#aliasCount').textContent.includes('1 of 2')`));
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
    await js(`document.body.innerText.includes('1,234 entries') &&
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
              document.body.innerText.includes('3 secret-looking')`));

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
