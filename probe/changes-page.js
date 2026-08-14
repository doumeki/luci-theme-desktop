/* Verify A2 (master 0.1.0-81): the changes toast's View opens the
 * self-contained /admin/desktop/changes page in a WM window:
 *  1. login (PROBE_SSH ubus session on 2.253 / empty-password curl on mobile)
 *  2. open system page, change language + Save → session-side uci delta
 *  3. desktop shell → changes toast → click card → window with the
 *     /admin/desktop/changes iframe (NOT /admin/uci/changes?embed=1)
 *  4. inside the iframe: count badge, change rows, Apply/Revert visible
 *  5. click Revert → list empties → page posts desktop-app-close →
 *     shell closes the window on its own
 * Usage (run from theme git root):
 *   2.253: PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *          PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/changes-page.js
 *   1.1:   node probe/changes-page.js
 */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

const SETLANG = "return (function(){ var sels = document.querySelectorAll('select'); var sel = null; for (var i = 0; i < sels.length; i++) { if (sels[i].id.indexOf('_lang') !== -1) { sel = sels[i]; break; } } if (!sel) return JSON.stringify({err: 'no lang select'}); sel.value = (sel.value === 'zh_cn') ? 'en' : 'zh_cn'; return JSON.stringify({set: sel.value}); })()";
const SAVE = "return (function(){ var b = document.querySelector('button.cbi-button-save') || document.querySelector('input.cbi-button-save'); if (!b) return JSON.stringify({err: 'no save btn'}); b.click(); return 'save-clicked'; })()";
const TOAST_DUMP = "return (function(){ var t = document.querySelector('.desktop-toast[data-key=\"changes\"]'); if (!t) return JSON.stringify({err: 'no toast'}); var act = t.querySelector('.toast-action'); return JSON.stringify({msg: (t.querySelector('.toast-msg')||{}).innerText || null, actionLabel: act ? act.innerText : null}); })()";
const CLICK_CARD = "return (function(){ var t = document.querySelector('.desktop-toast[data-key=\"changes\"]'); if (!t) return JSON.stringify({err: 'no toast'}); t.click(); return 'clicked-card'; })()";
const WIN_DUMP = "return (function(){ var wins = document.querySelectorAll('.window, .desktop-window'); var out = []; for (var i = 0; i < wins.length; i++) { var f = wins[i].querySelector('iframe'); out.push({title: (wins[i].querySelector('.window-title')||{}).innerText || '', iframe: f ? f.src : null}); } return JSON.stringify(out); })()";
const PAGE_DUMP = "return (function(){ var f = document.querySelector('.window iframe'); if (!f) return JSON.stringify({err: 'no iframe'}); var d = f.contentDocument; if (!d) return JSON.stringify({err: 'no doc'}); function vis(s){ var el = d.querySelector(s); if (!el) return 'missing'; var c = getComputedStyle(el); return (c.display !== 'none' && el.offsetHeight > 0) ? 'visible' : 'hidden'; } var chgs = []; d.querySelectorAll('.chg').forEach(function(x){ chgs.push((x.innerText||'').trim().slice(0,80)); }); return JSON.stringify({count: (d.querySelector('#count')||{}).textContent || null, chgs: chgs, apply: vis('#apply'), revert: vis('#revert'), status: (d.querySelector('#status')||{}).textContent || null}); })()";
const CLICK_REVERT = "return (function(){ var f = document.querySelector('.window iframe'); if (!f) return JSON.stringify({err: 'no iframe'}); var d = f.contentDocument; var b = d.querySelector('#revert'); if (!b) return JSON.stringify({err: 'no revert btn'}); b.click(); return 'revert-clicked'; })()";

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await assertTheme(sid, 'desktop');
    const R = `http://${lib.ROUTER}`;

    await nav(sid, `${R}/cgi-bin/luci/admin/system/system?embed=1`); await sleep(4500);
    console.log('[setlang]', await exec(sid, SETLANG));
    console.log('[save]', await exec(sid, SAVE));
    await sleep(4000);

    await nav(sid, `${R}/cgi-bin/luci/`); await sleep(4000);
    await sleep(12000); // poll every 10s
    console.log('[toast]', await exec(sid, TOAST_DUMP));
    console.log('[click-card]', await exec(sid, CLICK_CARD));
    await sleep(3500);
    console.log('[windows]', await exec(sid, WIN_DUMP));
    console.log('[page]', await exec(sid, PAGE_DUMP));

    console.log('[click-revert]', await exec(sid, CLICK_REVERT));
    await sleep(5000); // revert + reload + empty state → desktop-app-close
    console.log("[after-revert-page]", await exec(sid, PAGE_DUMP));
    console.log("[windows-after-revert]", await exec(sid, WIN_DUMP));

    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });

/* diag extension: dump iframe state right after revert */
