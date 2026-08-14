/* Verify A1 (master 0.1.0-80): the whole toast card opens the action's
 * window — not just the View button — while ✕ stays exclusive.
 * Real user path:
 *  1. login (PROBE_SSH ubus session on 2.253 / empty-password curl on mobile)
 *  2. open system page, change language select + Save → session-side uci delta
 *  3. open desktop shell (same session) → poll pops the "Unsaved Changes" toast
 *  4. click the toast CARD BODY → expect a WM window opens (same as View btn)
 *  5. bell re-pop, click ✕ → toast dismisses, NO window opens (exclusion)
 * The uci delta is session-scoped and dies with the session — no cleanup.
 * Usage (run from theme git root):
 *   2.253: PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *          PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/toast-card-click.js
 *   1.1:   node probe/toast-card-click.js
 */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

const SETLANG = "return (function(){ var sels = document.querySelectorAll('select'); var sel = null; for (var i = 0; i < sels.length; i++) { if (sels[i].id.indexOf('_lang') !== -1) { sel = sels[i]; break; } } if (!sel) return JSON.stringify({err: 'no lang select'}); sel.value = (sel.value === 'zh_cn') ? 'en' : 'zh_cn'; return JSON.stringify({set: sel.value}); })()";
const SAVE = "return (function(){ var b = document.querySelector('button.cbi-button-save') || document.querySelector('input.cbi-button-save'); if (!b) return JSON.stringify({err: 'no save btn'}); b.click(); return 'save-clicked'; })()";
const TOAST_DUMP = "return (function(){ var t = document.querySelector('.desktop-toast[data-key=\"changes\"]'); if (!t) return JSON.stringify({err: 'no toast', all: (function(){ var a = []; document.querySelectorAll('.desktop-toast').forEach(function(x){ a.push(x.getAttribute('data-key')); }); return a; })()}); var act = t.querySelector('.toast-action'); return JSON.stringify({title: (t.querySelector('.toast-title')||{}).innerText || null, msg: (t.querySelector('.toast-msg')||{}).innerText || null, hasActionBtn: !!act, actionLabel: act ? act.innerText : null, cursor: getComputedStyle(t).cursor}); })()";
const CLICK_CARD = "return (function(){ var t = document.querySelector('.desktop-toast[data-key=\"changes\"]'); if (!t) return JSON.stringify({err: 'no toast'}); var r = t.getBoundingClientRect(); t.click(); return JSON.stringify({clicked: 'card-body', w: Math.round(r.width), h: Math.round(r.height)}); })()";
const WIN_DUMP = "return (function(){ var wins = document.querySelectorAll('.window, .desktop-window'); var out = []; for (var i = 0; i < wins.length; i++) { var f = wins[i].querySelector('iframe'); out.push({title: (wins[i].querySelector('.window-title')||{}).innerText || '', iframe: f ? f.src : null}); } return JSON.stringify(out); })()";
const CLOSE_WINDOWS = "return (function(){ var reg = (window.LuCIDesktop && LuCIDesktop.windows) || {}; var n = 0; for (var id in reg) { if (window.WM) { WM.close(id); n++; } } return 'closed ' + n; })()";
const BELL = "return (function(){ var b = document.getElementById('btn-notifications'); if (!b) return JSON.stringify({err: 'no bell'}); b.click(); return 'bell-clicked'; })()";
const CLICK_CLOSE = "return (function(){ var t = document.querySelector('.desktop-toast[data-key=\"changes\"]'); if (!t) return JSON.stringify({err: 'no toast'}); var c = t.querySelector('.toast-close'); if (!c) return JSON.stringify({err: 'no close btn'}); c.click(); return 'close-clicked'; })()";

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await assertTheme(sid, 'desktop');
    const R = `http://${lib.ROUTER}`;

    // 1) system page: change lang + save → session delta
    await nav(sid, `${R}/cgi-bin/luci/admin/system/system?embed=1`); await sleep(4500);
    console.log('[setlang]', await exec(sid, SETLANG));
    console.log('[save]', await exec(sid, SAVE));
    await sleep(4000);

    // 2) desktop shell (same session) → poll pops changes toast
    await nav(sid, `${R}/cgi-bin/luci/`); await sleep(4000);
    console.log('[shell]', await exec(sid, `return JSON.stringify({url: location.pathname, hasTaskbar: !!document.getElementById('taskbar')})`));
    await sleep(12000); // poll every 10s
    console.log('[toast]', await exec(sid, TOAST_DUMP));

    // 3) click the CARD BODY (not the button) → window must open
    console.log('[click-card]', await exec(sid, CLICK_CARD));
    await sleep(3500);
    console.log('[windows]', await exec(sid, WIN_DUMP));

    // 4) exclusion: close windows, bell re-pop, click ✕ → NO window opens
    console.log('[close-windows]', await exec(sid, CLOSE_WINDOWS));
    await sleep(1000);
    console.log('[bell]', await exec(sid, BELL));
    await sleep(1500);
    console.log('[toast2]', await exec(sid, TOAST_DUMP));
    console.log('[click-close]', await exec(sid, CLICK_CLOSE));
    await sleep(2500);
    console.log('[windows2]', await exec(sid, WIN_DUMP));

    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
