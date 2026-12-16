'use strict';
/* TerminalForge packaged-app smoke helper by A.R.J. Not shipped in the app.
   The packaged binary is launched under Xvfb with a seeded fake home by the
   release check; this file documents the expected visible state. */
console.log('Launch: TERMINALFORGE_HOME=<seeded-home> xvfb-run -a <AppImage> --no-sandbox');
console.log('Expect: window titled TerminalForge, Overview cards populated, no crash.');
