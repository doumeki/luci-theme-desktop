/* pw-alert-cdp.js — Edge headless + CDP 验证 desktop-pw-alert 渲染
 * （firefox headless 连续 SIGKILL，改用 Edge——记忆：状态页等重页面用
 * Edge CDP 稳定）。验证：1.1 上 420px 视口 pw-alert 应 HIDDEN、1400px 应 VISIBLE。
 * 依赖：Node v24 原生 WebSocket + /usr/bin/microsoft-edge。
 * 注意：清理进程用 pkill -x（-f 会匹配 bash 命令行自杀——记忆坑）。
 */
'use strict';
const { spawn, execSync } = require('child_process');
const http = require('http');

const EDGE = '/usr/bin/microsoft-edge';
const PORT = 9223;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function req(method, path) {
    return new Promise((res, rej) => {
        const r = http.request({ host: '127.0.0.1', port: PORT, path, method }, resp => {
            let x = ''; resp.on('data', c => x += c);
            resp.on('end', () => { try { res(JSON.parse(x)); } catch (e) { rej(new Error('non-JSON: ' + x.slice(0, 80))); } });
        });
        r.on('error', rej);
        r.end();
    });
}
const getJson = p => req('GET', p);
const putJson = p => req('PUT', p);

function cdpSend(ws, id, method, params) {
    ws.send(JSON.stringify({ id, method, params }));
    return new Promise((res, rej) => {
        const onMsg = (ev) => {
            const m = JSON.parse(ev.data);
            if (m.id === id) {
                ws.removeEventListener('message', onMsg);
                m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
            }
        };
        ws.addEventListener('message', onMsg);
    });
}

(async () => {
    try { execSync('pkill -9 -x microsoft-edge 2>/dev/null; pkill -9 -x microsoft-edge-crashpad 2>/dev/null; true'); } catch (e) {}
    await sleep(500);
    const edge = spawn(EDGE, ['--headless', '--disable-gpu', '--no-sandbox',
        '--remote-debugging-port=' + PORT, 'about:blank'], { stdio: 'ignore' });
    for (let i = 0; i < 40; i++) {
        try { await getJson('/json/version'); break; } catch (e) { await sleep(300); }
    }
    const jar = '/tmp/pw-cdp-cookies.txt';
    execSync(`curl -s -c ${jar} -o /dev/null -d "luci_username=root&luci_password=" "http://192.0.2.1/cgi-bin/luci/"`);
    const cookieLine = execSync(`grep sysauth_http ${jar} | awk '{print $7}'`).toString().trim();

    async function check(w, h) {
        const tab = await putJson('/json/new?http://192.0.2.1/cgi-bin/luci/');
        const ws = new WebSocket(tab.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
        await cdpSend(ws, 1, 'Network.enable', {});
        await cdpSend(ws, 2, 'Network.setCookie', { name: 'sysauth_http', value: cookieLine, domain: '192.0.2.1', path: '/' });
        await cdpSend(ws, 3, 'Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
        await cdpSend(ws, 4, 'Page.enable', {});
        await cdpSend(ws, 5, 'Page.navigate', { url: 'http://192.0.2.1/cgi-bin/luci/' });
        await sleep(8000);
        const r = await cdpSend(ws, 6, 'Runtime.evaluate', {
            expression: `(function(){
                var el = document.getElementById('desktop-pw-alert');
                if (!el) return 'NO-ELEMENT';
                return getComputedStyle(el).display === 'none' ? 'HIDDEN' : 'VISIBLE';
            })()`, returnByValue: true });
        const v = r.result && r.result.value;
        console.log('[' + w + 'x' + h + '] pw-alert: ' + v);
        ws.close();
        return v;
    }
    const m = await check(420, 740);
    const dt = await check(1400, 900);
    console.log(m === 'HIDDEN' && dt === 'VISIBLE' ? '== pw-alert mobile-hide PASS' : '== pw-alert check FAIL');
    edge.kill();
    try { execSync('pkill -9 -x microsoft-edge 2>/dev/null; pkill -9 -x microsoft-edge-crashpad 2>/dev/null; true'); } catch (e) {}
    process.exit(m === 'HIDDEN' && dt === 'VISIBLE' ? 0 : 1);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
