/* Verify A2 apply flow: changes page Apply → commit + luci-reload →
 * page reloads empty → desktop-app-close → shell closes the window.
 * Restores luci.main.lang afterwards via ssh (uci set + commit).
 * Usage: PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *        PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/changes-apply.js
 */
'use strict';
const lib = require('./lib.js');
const { execSync } = require('child_process');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

const SETLANG = "return (function(){ var sels = document.querySelectorAll('select'); var sel = null; for (var i = 0; i < sels.length; i++) { if (sels[i].id.indexOf('_lang') !== -1) { sel = sels[i]; break; } } if (!sel) return JSON.stringify({err: 'no lang select'}); var cur = sel.value; sel.value = (cur === 'zh_cn') ? 'en' : 'zh_cn'; return JSON.stringify({from: cur, to: sel.value}); })()";
const SAVE = "return (function(){ var b = document.querySelector('button.cbi-button-save') || document.querySelector('input.cbi-button-save'); if (!b) return JSON.stringify({err: 'no save btn'}); b.click(); return 'save-clicked'; })()";
const CLICK_CARD = "return (function(){ var t = document.querySelector('.desktop-toast[data-key=\"changes\"]'); if (!t) return JSON.stringify({err: 'no toast'}); t.click(); return 'clicked-card'; })()";
const PAGE_DUMP = "return (function(){ var f = document.querySelector('.window iframe'); if (!f) return JSON.stringify({err: 'no iframe'}); var d = f.contentDocument; return JSON.stringify({count: (d.querySelector('#count')||{}).textContent || null, status: (d.querySelector('#status')||{}).textContent || null}); })()";
const CLICK_APPLY = "return (function(){ var f = document.querySelector('.window iframe'); if (!f) return JSON.stringify({err: 'no iframe'}); var d = f.contentDocument; var b = d.querySelector('#apply'); if (!b) return JSON.stringify({err: 'no apply btn'}); b.click(); return 'apply-clicked'; })()";
const WIN_DUMP = "return (function(){ var wins = document.querySelectorAll('.window, .desktop-window'); var out = []; for (var i = 0; i < wins.length; i++) { var f = wins[i].querySelector('iframe'); out.push({title: (wins[i].querySelector('.window-title')||{}).innerText || '', iframe: f ? f.src : null}); } return JSON.stringify(out); })()";
const SAVED_TOAST = "return (function(){ var t = document.querySelector('.desktop-toast[data-key=\"saved\"]'); return t ? ((t.querySelector('.toast-msg')||{}).innerText || null) : 'none'; })()";

(async () => {
    const HOST = process.env.PROBE_SSH;
    const KEY = process.env.PROBE_SSH_KEY ? `-i ${process.env.PROBE_SSH_KEY}` : '';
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
    await sleep(12000);
    console.log('[click-card]', await exec(sid, CLICK_CARD));
    await sleep(3500);
    console.log('[page-before]', await exec(sid, PAGE_DUMP));
    console.log('[click-apply]', await exec(sid, CLICK_APPLY));
    await sleep(6000); // apply + reload + empty → desktop-app-close
    console.log('[page-after]', await exec(sid, PAGE_DUMP));
    console.log('[windows-after]', await exec(sid, WIN_DUMP));
    console.log('[saved-toast]', await exec(sid, SAVED_TOAST));

    // verify commit landed + restore original value
    const chg = execSync(`ssh ${KEY} root@${HOST} 'uci changes'`, { encoding: 'utf8' });
    console.log('[uci-changes-after]', JSON.stringify(chg.trim()));
    const lang = execSync(`ssh ${KEY} root@${HOST} 'uci get luci.main.lang'`, { encoding: 'utf8' }).trim();
    console.log('[lang-committed]', lang);
    console.log('[restore]', execSync(`ssh ${KEY} root@${HOST} 'uci set luci.main.lang=en; uci commit luci; uci get luci.main.lang'`, { encoding: 'utf8' }).trim());

    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
