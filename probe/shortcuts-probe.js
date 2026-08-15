/* shortcuts-probe (B1): the Terminal default shortcut must match reality —
 * present when ttyd is installed (menu tree has the page), hidden when the
 * page 404s. On 253 (ttyd installed, legacy path /admin/system/terminal)
 * the icon must show. Also verifies probeDefaultShortcuts didn't hide it.
 * Usage: PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *        PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/shortcuts-probe.js
 */
'use strict';
const { execSync } = require('child_process');
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

(async () => {
    const host = process.env.PROBE_ROUTER || '192.0.2.1';
    const key = process.env.PROBE_SSH_KEY ? `-i ${process.env.PROBE_SSH_KEY}` : '';
    let ttyd = 0;
    try { ttyd = parseInt(execSync(`ssh ${key} root@${host} 'opkg list-installed 2>/dev/null | grep -c ttyd'`, { encoding: 'utf8' }).trim() || '0', 10); } catch (e) {}

    await startGecko();
    const sid = await newSession();
    await login(sid);
    await assertTheme(sid, 'desktop');
    const R = `http://${lib.ROUTER}`;
    await nav(sid, `${R}/cgi-bin/luci/`); await sleep(9000);
    const icons = await exec(sid, `return (function(){
        var found = [];
        document.querySelectorAll('.desktop-icon').forEach(function(el){
            var u = el.getAttribute('data-url') || '';
            if (/terminal|ttyd/.test(u)) found.push(u);
        });
        return JSON.stringify(found);
    })()`);
    console.log('[ttyd installed]', ttyd > 0 ? 'yes' : 'no');
    console.log('[terminal icons]', icons);
    const ok = ttyd > 0 ? icons.indexOf('/admin/system/terminal') !== -1 : icons === '[]';
    console.log(ok ? '== shortcuts-probe PASS' : '== shortcuts-probe FAIL');
    await finish(sid);
    process.exit(ok ? 0 : 1);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
