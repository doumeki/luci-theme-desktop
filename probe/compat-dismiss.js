/* Verify A3 (master 0.1.0-82): platform-compat toast dismissal semantics —
 * probePlatform no longer passes force:true, so:
 *  1. with dismissKey persisted (✕ clicked before) → notify() is a no-op
 *  2. without dismissKey → toast appears
 *  3. clicking ✕ persists the dismissal (localStorage)
 *  4. bell replay still forces it back (force in the bell handler only)
 * 2.253's platform probe reports no warnings (dmidecode/curl/top all ok),
 * so the checks run the exact tray.js path probePlatform uses, driven
 * directly.
 * Usage: PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *        PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/compat-dismiss.js
 */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

const KEY = 'desktop.compat_toast_dismissed';
const NOTIFY = "return (function(){ window.TrayManager.notify('simulated compat warn', {type:'warn', title:'Platform compatibility', key:'platform-compat', dismissKey:'" + KEY + "'}); var t = document.querySelector('.desktop-toast[data-key=\"platform-compat\"]:not(.toast-hiding)'); return t ? 'toast-on-screen' : 'no-toast'; })()";
const SET_DISMISSED = `return (function(){ localStorage.setItem('${KEY}', '1'); return 'dismissed-set'; })()`;
const CLEAR_DISMISSED = `return (function(){ localStorage.removeItem('${KEY}'); return 'dismissed-cleared'; })()`;
const CLOSE_X = "return (function(){ var t = document.querySelector('.desktop-toast[data-key=\"platform-compat\"]:not(.toast-hiding)'); if (!t) return 'no-toast'; t.querySelector('.toast-close').click(); return 'x-clicked'; })()";
const GET_DISMISSED = `return (function(){ return localStorage.getItem('${KEY}') || 'unset'; })()`;
const BELL = "return (function(){ var b = document.getElementById('btn-notifications'); if (!b) return 'no-bell'; window.LuCIDesktop._platformWarns = ['simulated compat warn']; b.click(); return 'bell-clicked'; })()";
const TOASTS = "return (function(){ var a = []; document.querySelectorAll('.desktop-toast:not(.toast-hiding)').forEach(function(t){ a.push(t.getAttribute('data-key')); }); return JSON.stringify(a); })()";

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await assertTheme(sid, 'desktop');
    await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/`);
    await sleep(8000);

    console.log('[1 dismissed-persisted]', await exec(sid, SET_DISMISSED));
    console.log('[1 notify]', await exec(sid, NOTIFY), '(expect no-toast)');
    console.log('[2 cleared]', await exec(sid, CLEAR_DISMISSED));
    console.log('[2 notify]', await exec(sid, NOTIFY), '(expect toast-on-screen)');
    console.log('[3 x-click]', await exec(sid, CLOSE_X));
    await sleep(600);
    console.log('[3 persisted]', await exec(sid, GET_DISMISSED), '(expect 1)');
    console.log('[4 bell]', await exec(sid, BELL));
    await sleep(800);
    console.log('[4 toasts]', await exec(sid, TOASTS), '(expect platform-compat)');

    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
