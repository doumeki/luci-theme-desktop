/* UI exploration audit: dump per-page structure (controls, tabs, overflow,
 * interaction errors) so desktop vs mobile viewports can be compared.
 * Usage: node probe/audit-explore.js [desktop|mobile]
 *   desktop = 1600x900, mobile = 420x800 (F12-emulation equivalent)
 * PAGES env = comma-separated paths; default list below.
 */
'use strict';
const http = require('http');
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, login, finish, ROUTER } = lib;

function wd(m, p, b, t) { return new Promise((res, rej) => { const d = b ? JSON.stringify(b) : null; const r = http.request({ host: '127.0.0.1', port: 4444, path: p, method: m, headers: { 'Content-Type': 'application/json' } }, s => { let x = ''; s.on('data', c => x += c); s.on('end', () => res({ status: s.statusCode, body: x })); }); r.setTimeout(t || 30000, () => r.destroy(new Error('t'))); r.on('error', rej); if (d) r.write(d); r.end(); }); }

const DEFAULTS = [
    '/cgi-bin/luci/admin/status/overview',
    '/cgi-bin/luci/admin/system/system',
    '/cgi-bin/luci/admin/network/network',
    '/cgi-bin/luci/admin/network/firewall',
    '/cgi-bin/luci/admin/services/appfilter',
    '/cgi-bin/luci/admin/services/AdGuardHome',
    '/cgi-bin/luci/admin/services/passwall2',
    '/cgi-bin/luci/admin/system/admin',
    '/cgi-bin/luci/admin/network/diag',
    '/cgi-bin/luci/admin/system/ttyd'
];

const DUMP = `return (function(){
    var out = {
        title: (document.title || '').slice(0, 50),
        vw: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
        tabs: [],
        btns: [],
        cbs: 0,
        rows: 0,
        iframes: document.querySelectorAll('iframe').length,
        errs: window.__errs || []
    };
    document.querySelectorAll('.cbi-tabmenu a, .cbi-tab a, [data-tab-title], li[class*="tab"] a, .tabmenu-item a').forEach(function(x){
        var t = (x.innerText || '').trim().slice(0, 24);
        if (t) out.tabs.push(t);
    });
    document.querySelectorAll('button, .btn, .cbi-button, input[type="submit"], input[type="button"]').forEach(function(b){
        var r = b.getBoundingClientRect();
        var t = (b.innerText || b.value || b.title || b.className || '').trim().slice(0, 18);
        if (t && r.width > 0) out.btns.push(t + '@' + Math.round(r.width) + 'x' + Math.round(r.height));
    });
    out.cbs = document.querySelectorAll('input[type="checkbox"]').length;
    out.rows = document.querySelectorAll('table tbody tr, .cbi-section-table tbody tr').length;
    return JSON.stringify(out);
})()`;

const CLICK_FIRST_TAB = `return (function(){
    var a = document.querySelector('.cbi-tabmenu a, .cbi-tab a, li[class*="tab"] a');
    if (!a) return 'no-tab';
    try { a.click(); return 'tab-clicked:' + (a.innerText || '').trim().slice(0, 16); } catch (e) { return 'tab-err'; }
})()`;

const HOOK = `return (function(){
    if (window.__errHooked) return 'already';
    window.__errs = [];
    window.addEventListener('error', function(e) { window.__errs.push('E:' + (e.message || '').slice(0, 80)); });
    window.addEventListener('unhandledrejection', function(e) { window.__errs.push('P:' + String(e.reason || '').slice(0, 80)); });
    window.__errHooked = true;
    return 'hooked';
})()`;

(async () => {
    const mode = (process.argv[2] || 'desktop');
    const W = mode === 'mobile' ? 420 : 1600;
    const H = mode === 'mobile' ? 800 : 900;
    const PAGES = (process.env.PAGES ? process.env.PAGES.split(',') : DEFAULTS).map(p => p.trim());
    await startGecko();
    const rs = await wd('POST', '/session', { capabilities: { alwaysMatch: { pageLoadStrategy: 'none', 'moz:firefoxOptions': { args: ['--headless', `--width=${W}`, `--height=${H}`] } } } }, 90000);
    const sid = JSON.parse(rs.body).value.sessionId;
    await login(sid);
    console.log('==== ' + mode.toUpperCase() + ' ' + W + 'x' + H + ' ====');
    for (const p of PAGES) {
        await nav(sid, `http://${ROUTER}${p}?embed=1`);
        await sleep(5000);
        await exec(sid, HOOK);
        let r1 = 'ERR';
        try { r1 = await exec(sid, DUMP); } catch (e) { r1 = 'EXEC-FAIL:' + e.message; }
        console.log('--- ' + p.replace('/cgi-bin/luci', ''));
        console.log('  ' + r1);
        const tab = await exec(sid, CLICK_FIRST_TAB);
        if (tab && tab.indexOf('tab-clicked') === 0) {
            await sleep(2000);
            const r2 = await exec(sid, DUMP);
            console.log('  [after ' + tab + '] ' + r2);
        }
    }
    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
