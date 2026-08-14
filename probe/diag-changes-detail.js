/* Diag: changes window detail rows (runtime-agnostic; 1.1 default, 2.253 with PROBE_SSH): after a real page save (lang, no apply),
 * does the /admin/desktop/changes window show detail rows (sec/opt/val)
 * or only config names? Usage: node probe/diag-changes-11.js  (1.1 default) */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

const SETLANG = "return (function(){ var sels = document.querySelectorAll('select'); var sel = null; for (var i = 0; i < sels.length; i++) { if (sels[i].id.indexOf('_lang') !== -1) { sel = sels[i]; break; } } if (!sel) return JSON.stringify({err: 'no lang select'}); var cur = sel.value; sel.value = (cur === 'zh_cn') ? 'en' : 'zh_cn'; return JSON.stringify({from: cur, to: sel.value}); })()";
const SAVE = "return (function(){ var b = document.querySelector('button.cbi-button-save') || document.querySelector('input.cbi-button-save'); if (!b) return JSON.stringify({err: 'no save btn'}); b.click(); return 'save-clicked'; })()";
const PAGE_DUMP = "return (function(){ var d = document; return JSON.stringify({count: (d.querySelector('#count')||{}).textContent || null, rows: (function(){ var a=[]; d.querySelectorAll('.chg').forEach(function(x){ a.push((x.innerText||'').trim()); }); return a; })(), apply: (d.querySelector('#apply')||{}).innerText || null, revert: (d.querySelector('#revert')||{}).innerText || null}); })()";
const RAW_API = "return fetch('/cgi-bin/luci/admin/desktop/uci_changes').then(r => r.text()).then(t => t.slice(0, 500)).catch(e => 'ERR:' + e.message)";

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

    console.log('[raw-api]', await exec(sid, RAW_API));
    await nav(sid, `${R}/cgi-bin/luci/admin/desktop/changes`); await sleep(4000);
    console.log('[page]', await exec(sid, PAGE_DUMP));

    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
