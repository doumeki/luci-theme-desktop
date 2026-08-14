/* Verify dynamic cascade (0.1.0-87/70): new-window slots derive from the
 * on-screen window count — sequence (80,40),(110,70),(140,100),(170,130)
 * then wrap to (80,40); after closing ALL windows the next opening starts
 * at (80,40) again. Minimized windows don't occupy a slot.
 * Usage: PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *        PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/window-cascade.js
 */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

const URLS = ['/cgi-bin/luci/admin/status/overview', '/cgi-bin/luci/admin/system/system',
              '/cgi-bin/luci/admin/network/network', '/cgi-bin/luci/admin/system/leds',
              '/cgi-bin/luci/admin/services/ntp', '/cgi-bin/luci/admin/status/processes'];
const OPEN = u => `return (function(){ if (!window.WM) return 'no-WM'; WM.open('${u}', 'T'); return 'ok'; })()`;
const WINPOS = "return (function(){ var out = []; document.querySelectorAll('.window').forEach(function(w){ var r = w.getBoundingClientRect(); out.push(Math.round(r.left) + ',' + Math.round(r.top)); }); return JSON.stringify(out); })()";
const CLOSE_ALL = "return (function(){ var n = 0; for (var id in (window.LuCIDesktop && LuCIDesktop.windows || {})) { WM.close(id); n++; } return 'closed ' + n; })()";
const MINIMIZE_LAST = "return (function(){ var ids = Object.keys(window.LuCIDesktop.windows || {}); if (!ids.length) return 'none'; WM.minimize(ids[ids.length - 1]); return 'minimized ' + ids[ids.length - 1]; })()";

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await assertTheme(sid, 'desktop');
    await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/`);
    await sleep(8000);

    const expect = ['80,40', '110,70', '140,100', '170,130', '80,40', '110,70'];
    for (let i = 0; i < 6; i++) {
        console.log(`[open ${i + 1}]`, await exec(sid, OPEN(URLS[i])));
        await sleep(600);
        const pos = await exec(sid, WINPOS);
        console.log(`[positions]`, pos, pos === JSON.stringify(expect.slice(0, i + 1)) ? 'OK' : `EXPECTED ${JSON.stringify(expect.slice(0, i + 1))}`);
    }

    // minimize the last window → next open must reuse its slot (4 visible)
    console.log('[minimize-last]', await exec(sid, MINIMIZE_LAST));
    await sleep(600);
    console.log('[open-after-min]', await exec(sid, OPEN('/cgi-bin/luci/admin/status/overview')));
    await sleep(600);
    console.log('[positions]', await exec(sid, WINPOS), '(expect 4th-level slot reused: 170,130 for new window)');

    console.log('[close-all]', await exec(sid, CLOSE_ALL));
    await sleep(1200);
    console.log('[reopen]', await exec(sid, OPEN(URLS[0])));
    await sleep(600);
    console.log('[positions]', await exec(sid, WINPOS), '(expect 80,40)');

    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
