/* Verify window height ceiling (0.1.0-85): a normal window's height must
 * never exceed min(DEFAULT_HEIGHT=700, viewport - taskbar - 12px gap), and
 * the resize drag clamps to the same ceiling. Runs with a small viewport
 * (1200x600 → ceiling = 600-44-12 = 544) and a tall one (1600x900 →
 * ceiling stays at the 700 default).
 * Usage: PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *        PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/window-height.js
 */
'use strict';
const lib = require('./lib.js');
const http = require('http');
const { sleep, exec, nav, startGecko, login, assertTheme, finish, ROUTER } = lib;

function wd(method, urlPath, body, timeoutMs) {
    return new Promise((resolve, reject) => {
        const data = body ? JSON.stringify(body) : null;
        const req = http.request({ host: '127.0.0.1', port: 4444, path: urlPath, method,
            headers: { 'Content-Type': 'application/json' } }, res => {
            let b = ''; res.on('data', d => b += d);
            res.on('end', () => resolve({ status: res.statusCode, body: b }));
        });
        req.setTimeout(timeoutMs || 30000, () => req.destroy(new Error('wd timeout')));
        req.on('error', reject);
        if (data) req.write(data);
        req.end();
    });
}

async function newSessionWH(w, h) {
    const rs = await wd('POST', '/session', { capabilities: { alwaysMatch: { pageLoadStrategy: 'none', 'moz:firefoxOptions': { args: ['--headless', `--width=${w}`, `--height=${h}`] } } } }, 90000);
    return JSON.parse(rs.body).value.sessionId;
}

const OPEN = "return (function(){ if (!window.WM) return 'no-WM'; var id = WM.open('/cgi-bin/luci/admin/status/overview', 'Test'); return 'opened-' + id; })()";
const WIN_STATE = "return (function(){ var w = document.querySelector('.window:not(.maximized)'); if (!w) return 'no-window'; var r = w.getBoundingClientRect(); return JSON.stringify({h: Math.round(r.height), w: Math.round(r.width), top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight}); })()";
const RESIZE_S = "return (function(){ var w = document.querySelector('.window'); if (!w) return 'no-window'; var h = w.querySelector('.resize-handle.resize-s'); if (!h) return 'no-handle'; var r = w.getBoundingClientRect(); h.dispatchEvent(new MouseEvent('mousedown', {clientY: r.bottom, bubbles: true})); document.dispatchEvent(new MouseEvent('mousemove', {clientY: r.bottom + 900, bubbles: true})); document.dispatchEvent(new MouseEvent('mouseup', {bubbles: true})); return 'dragged-s'; })()";

(async () => {
    await startGecko();
    const sid = await newSessionWH(1200, 600);
    await login(sid);
    await assertTheme(sid, 'desktop');
    const R = `http://${ROUTER}`;

    await nav(sid, `${R}/cgi-bin/luci/`); await sleep(8000);
    console.log('[small-vp open]', await exec(sid, OPEN));
    await sleep(1500);
    console.log('[small-vp state]', await exec(sid, WIN_STATE), '(expect h=544, bottom<=556)');
    console.log('[small-vp resize-s+900]', await exec(sid, RESIZE_S));
    await sleep(800);
    console.log('[small-vp after-resize]', await exec(sid, WIN_STATE), '(expect h still 544)');
    await wd('DELETE', '/session/' + sid, null, 5000).catch(() => {});

    const sid2 = await newSessionWH(1600, 900);
    await login(sid2);
    await assertTheme(sid2, 'desktop');
    await nav(sid2, `${R}/cgi-bin/luci/`); await sleep(8000);
    console.log('[tall-vp open]', await exec(sid2, OPEN));
    await sleep(1500);
    console.log('[tall-vp state]', await exec(sid2, WIN_STATE), '(expect h=700 default)');
    console.log('[tall-vp resize-s+900]', await exec(sid2, RESIZE_S));
    await sleep(800);
    console.log('[tall-vp after-resize]', await exec(sid2, WIN_STATE), '(expect h still 700)');

    await finish(sid2);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
