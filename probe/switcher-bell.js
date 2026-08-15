/* switcher-bell (0.1.0-94/99): the mobile app switcher's 🔔 is the
 * notifications replay entry (the tray bell is hidden on mobile) and shows
 * the count badge. Clicking it closes the switcher and replays. Usage:
 * PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 PROBE_SSH_KEY=~/.ssh/id_ed253
 * node probe/switcher-bell.js
 */
'use strict';
const http = require('http');
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, login, finish } = lib;
function wd(m, p, b, t) { return new Promise((res, rej) => { const d = b ? JSON.stringify(b) : null; const r = http.request({ host: '127.0.0.1', port: 4444, path: p, method: m, headers: { 'Content-Type': 'application/json' } }, s => { let x = ''; s.on('data', c => x += c); s.on('end', () => res({ status: s.statusCode, body: x })); }); r.setTimeout(t || 30000, () => r.destroy(new Error('t'))); r.on('error', rej); if (d) r.write(d); r.end(); }); }

(async () => {
    await startGecko();
    const rs = await wd('POST', '/session', { capabilities: { alwaysMatch: { pageLoadStrategy: 'none', 'moz:firefoxOptions': { args: ['--headless', '--width=420', '--height=800'] } } } }, 90000);
    const sid = JSON.parse(rs.body).value.sessionId;
    await login(sid);
    const R = `http://${lib.ROUTER}`;
    await nav(sid, `${R}/cgi-bin/luci/`); await sleep(10000);
    await exec(sid, `return (function(){ if (LuCIDesktop.mobile) LuCIDesktop.mobile.openSwitcher(); return 'open'; })()`);
    await sleep(1200);
    const before = await exec(sid, `return (function(){
        var b = document.querySelector('#app-switcher .switcher-bell');
        var badge = document.querySelector('.switcher-bell-badge');
        return JSON.stringify({ bell: b ? 'present' : 'MISSING', badge: badge ? (badge.hidden ? 'hidden' : 'shows:' + badge.textContent) : 'MISSING' });
    })()`);
    console.log('[bell]', before);
    await exec(sid, `return (function(){ var b = document.querySelector('#app-switcher .switcher-bell'); if (b) b.click(); return 'clicked'; })()`);
    await sleep(1000);
    const after = await exec(sid, `return (function(){
        var sw = document.getElementById('app-switcher');
        return JSON.stringify({ switcher: sw && sw.style.display !== 'none' ? 'open' : 'closed', replayFn: typeof LuCIDesktop.replayNotifications });
    })()`);
    console.log('[after click]', after, '(expect switcher closed, replayFn function)');
    const d1 = JSON.parse(before), d2 = JSON.parse(after);
    const ok = d1.bell === 'present' && d2.switcher === 'closed' && d2.replayFn === 'function';
    console.log(ok ? '== switcher-bell PASS' : '== switcher-bell FAIL');
    await finish(sid);
    process.exit(ok ? 0 : 1);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
