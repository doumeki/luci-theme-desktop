'use strict';
const http = require('http');
const lib = require('/media/cry/a62b1c0f-a5d0-465d-b6ea-61df65da43b8/branch/5.4LEDE/package/custom/luci-theme-desktop/probe/lib.js');
const { sleep, exec, nav, startGecko, login, finish } = lib;
function wd(m, p, b, t) { return new Promise((res, rej) => { const d = b ? JSON.stringify(b) : null; const r = http.request({ host: '127.0.0.1', port: 4444, path: p, method: m, headers: { 'Content-Type': 'application/json' } }, s => { let x = ''; s.on('data', c => x += c); s.on('end', () => res({ status: s.statusCode, body: x })); }); r.setTimeout(t || 30000, () => r.destroy(new Error('t'))); r.on('error', rej); if (d) r.write(d); r.end(); }); }
(async () => {
    await startGecko();
    const rs = await wd('POST', '/session', { capabilities: { alwaysMatch: { pageLoadStrategy: 'none', 'moz:firefoxOptions': { args: ['--headless', '--width=420', '--height=800'] } } } }, 90000);
    const sid = JSON.parse(rs.body).value.sessionId;
    await login(sid);
    await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/admin/control/appfilter/user_list?embed=1`); await sleep(7000);
    const STATE = `return (function(){
        var vt = document.querySelector('.view-toggle');
        var bt = document.getElementById('btnTableView');
        var tw = document.getElementById('tableViewWrapper');
        var cw = document.getElementById('cardViewWrapper');
        return JSON.stringify({
            vw: window.innerWidth,
            toggle: vt ? getComputedStyle(vt).display : 'MISSING',
            btnTable: bt ? getComputedStyle(bt).display : 'MISSING',
            attr: document.body.getAttribute('data-appfilter-view') || '(unset)',
            table: tw ? getComputedStyle(tw).display : 'MISSING',
            card: cw ? getComputedStyle(cw).display : 'MISSING'
        });
    })()`;
    console.log('[mobile init]', await exec(sid, STATE));
    await exec(sid, `return (function(){ var b = document.getElementById('btnTableView'); if (b) b.click(); return 'clicked-table'; })()`);
    await sleep(800);
    console.log('[after table]', await exec(sid, STATE));
    await exec(sid, `return (function(){ var b = document.getElementById('btnCardView'); if (b) b.click(); return 'clicked-card'; })()`);
    await sleep(800);
    console.log('[after card]', await exec(sid, STATE));
    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
