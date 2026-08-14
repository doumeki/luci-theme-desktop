/* End-to-end changes-flow check on the real device (2.253, master 0.1.0-83):
 *  1. save a config WITHOUT applying → changes toast appears?
 *  2. toast button in Chinese? (查看)
 *  3. changes window can CONFIRM (保存&应用) and UNDO (放弃)?
 *  4. after Apply, does the changes window auto-close?
 * Flow drives the UI in zh_cn and ends with luci.main.lang=zh_cn committed
 * (the state that makes new sessions render Chinese), no pending deltas.
 * Usage: PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *        PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/changes-e2e.js
 */
'use strict';
const lib = require('./lib.js');
const { execSync } = require('child_process');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

const KEY = () => process.env.PROBE_SSH_KEY ? `-i ${process.env.PROBE_SSH_KEY}` : '';
const ssh = cmd => execSync(`ssh ${KEY()} root@${process.env.PROBE_SSH} ${JSON.stringify(cmd)}`, { encoding: 'utf8' });

const SETLANG_ZH = "return (function(){ var sels = document.querySelectorAll('select'); var sel = null; for (var i = 0; i < sels.length; i++) { if (sels[i].id.indexOf('_lang') !== -1) { sel = sels[i]; break; } } if (!sel) return JSON.stringify({err: 'no lang select'}); var cur = sel.value; sel.value = 'zh_cn'; return JSON.stringify({from: cur, to: sel.value}); })()";
const SETLANG_EN = "return (function(){ var sels = document.querySelectorAll('select'); var sel = null; for (var i = 0; i < sels.length; i++) { if (sels[i].id.indexOf('_lang') !== -1) { sel = sels[i]; break; } } if (!sel) return JSON.stringify({err: 'no lang select'}); var cur = sel.value; sel.value = 'en'; return JSON.stringify({from: cur, to: sel.value}); })()";
const SAVE = "return (function(){ var b = document.querySelector('button.cbi-button-save') || document.querySelector('input.cbi-button-save'); if (!b) return JSON.stringify({err: 'no save btn'}); b.click(); return 'save-clicked'; })()";
const TOAST_DUMP = "return (function(){ var t = document.querySelector('.desktop-toast[data-key=\"changes\"]:not(.toast-hiding)'); if (!t) return 'no-toast'; var act = t.querySelector('.toast-action'); return JSON.stringify({msg: (t.querySelector('.toast-msg')||{}).innerText || null, title: (t.querySelector('.toast-title')||{}).innerText || null, actionBtn: act ? act.innerText : null}); })()";
const CLICK_ACTION = "return (function(){ var t = document.querySelector('.desktop-toast[data-key=\"changes\"]:not(.toast-hiding)'); if (!t) return 'no-toast'; var a = t.querySelector('.toast-action'); if (!a) return 'no-action-btn'; a.click(); return 'action-clicked'; })()";
const WIN_DUMP = "return (function(){ var wins = document.querySelectorAll('.window, .desktop-window'); var out = []; for (var i = 0; i < wins.length; i++) { var f = wins[i].querySelector('iframe'); out.push({title: (wins[i].querySelector('.window-title')||{}).innerText || '', iframe: f ? f.src : null}); } return JSON.stringify(out); })()";
const PAGE_DUMP = "return (function(){ var f = document.querySelector('.window iframe'); if (!f) return 'no-iframe'; var d = f.contentDocument; if (!d) return 'no-doc'; function txt(s){ var el = d.querySelector(s); return el ? (el.innerText||'').trim().slice(0,40) : 'missing'; } var chgs = []; d.querySelectorAll('.chg').forEach(function(x){ chgs.push((x.innerText||'').trim().slice(0,60)); }); return JSON.stringify({count: (d.querySelector('#count')||{}).textContent || null, chgs: chgs, applyBtn: txt('#apply'), revertBtn: txt('#revert')}); })()";
const CLICK_APPLY = "return (function(){ var f = document.querySelector('.window iframe'); if (!f) return 'no-iframe'; var b = f.contentDocument.querySelector('#apply'); if (!b) return 'no-apply-btn'; b.click(); return 'apply-clicked'; })()";
const CLICK_REVERT = "return (function(){ var f = document.querySelector('.window iframe'); if (!f) return 'no-iframe'; var b = f.contentDocument.querySelector('#revert'); if (!b) return 'no-revert-btn'; b.click(); return 'revert-clicked'; })()";

async function waitToast(sid) {
    for (let i = 0; i < 8; i++) {
        const t = await exec(sid, TOAST_DUMP);
        if (!t.startsWith('no-toast')) return t;
        await sleep(2000);
    }
    return 'no-toast';
}

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await assertTheme(sid, 'desktop');
    const R = `http://${lib.ROUTER}`;
    console.log('[pre] pending:', JSON.stringify(ssh('uci changes').trim()), '| lang:', ssh('uci get luci.main.lang').trim());

    // --- 1) save a config WITHOUT applying (lang → zh_cn) ---
    await nav(sid, `${R}/cgi-bin/luci/admin/system/system?embed=1`); await sleep(4500);
    console.log('[setlang]', await exec(sid, SETLANG_ZH));
    console.log('[save(no apply)]', await exec(sid, SAVE));
    await sleep(4000);
    console.log('[pending]', JSON.stringify(ssh('uci changes').trim()));

    // --- 2) shell → toast ---
    await nav(sid, `${R}/cgi-bin/luci/`); await sleep(4000);
    console.log('[toast]', await waitToast(sid));

    // --- 3) open changes window via the toast's 查看 button ---
    console.log('[click-查看]', await exec(sid, CLICK_ACTION));
    await sleep(3500);
    console.log('[windows]', await exec(sid, WIN_DUMP));
    console.log('[page]', await exec(sid, PAGE_DUMP));

    // --- 4) CONFIRM (保存&应用) → window must auto-close ---
    console.log('[click-保存&应用]', await exec(sid, CLICK_APPLY));
    await sleep(6000);
    console.log('[windows-after-apply]', await exec(sid, WIN_DUMP));
    console.log('[pending-after-apply]', JSON.stringify(ssh('uci changes').trim()));
    console.log('[lang-committed]', ssh('uci get luci.main.lang').trim());

    // --- 5) UNDO path: new delta, open window, click 放弃 (Revert) ---
    await nav(sid, `${R}/cgi-bin/luci/admin/system/system?embed=1`); await sleep(4500);
    console.log('[setlang-back]', await exec(sid, SETLANG_EN));
    console.log('[save]', await exec(sid, SAVE));
    await sleep(4000);
    await nav(sid, `${R}/cgi-bin/luci/`); await sleep(4000);
    console.log('[toast2]', await waitToast(sid));
    console.log('[click-查看]', await exec(sid, CLICK_ACTION));
    await sleep(3500);
    console.log('[page2]', await exec(sid, PAGE_DUMP));
    console.log('[click-放弃]', await exec(sid, CLICK_REVERT));
    await sleep(6000);
    console.log('[windows-after-revert]', await exec(sid, WIN_DUMP));
    console.log('[pending-after-revert]', JSON.stringify(ssh('uci changes').trim()));
    console.log('[lang-final]', ssh('uci get luci.main.lang').trim());

    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
