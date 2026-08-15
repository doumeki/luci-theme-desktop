/* iface-poll: the legacy interface-overview page must have #xhr_poll_status
 * and its XHR polling must start — icons flip from ethernet_disabled to
 * ethernet (color) within ~2 polls. Covers 0.1.0-88/89 (element missing in
 * embedded mode killed the poll: stuck at "collecting data", gray icons).
 * Usage: PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *        PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/iface-poll.js
 */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await assertTheme(sid, 'desktop');
    const R = `http://${lib.ROUTER}`;
    await nav(sid, `${R}/cgi-bin/luci/admin/network/network?embed=1`);
    await sleep(5000);
    const poll = await exec(sid, `return (function(){ return document.getElementById('xhr_poll_status') ? 'present' : 'MISSING'; })()`);
    console.log('[xhr_poll_status]', poll);
    await sleep(12000);   // polling every ~5s
    const icons = await exec(sid, `return (function(){
        var out = [];
        document.querySelectorAll('img[src*="icons/ethernet"]').forEach(function(im){ out.push(im.src.split('/').pop()); });
        return JSON.stringify(out);
    })()`);
    console.log('[icons after poll]', icons, '(expect ethernet.png present — polling works)');
    const ok = poll === 'present' && icons.indexOf('ethernet.png') !== -1;
    console.log(ok ? '== iface-poll PASS' : '== iface-poll FAIL');
    await finish(sid);
    process.exit(ok ? 0 : 1);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
