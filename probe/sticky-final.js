/* sticky-final.js — 便笺新模型全场景验证（7 色页 + JSON 文件存储）：
 *  1. 桌面/移动端加载：槽位 1+3 显示（内容各自页内），槽位 2 无
 *  2. 切色 = 切换显示页：切到某色显示该色页内容，各页内容独立保留
 *  3. 输入写入当前显示页（notes[activeColor]），文件原子落盘
 *  4. ✕ 关闭 = closed（内容保留、全视图隐藏）；重开恢复
 *  5. 跨视图共享：桌面写的页内容移动端可见
 * 用法同其它探针（PROBE_ROUTER/PROBE_SSH 针对 253）。
 * 数据文件: /etc/luci-theme-desktop/stickysync.json
 */
'use strict';
const http = require('http');
const { execSync } = require('child_process');
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, login, finish } = lib;

const SYNC_FILE = '/etc/luci-theme-desktop/stickysync.json';
function wd(m, p, b, t) { return new Promise((res, rej) => { const d = b ? JSON.stringify(b) : null; const r = http.request({ host: '127.0.0.1', port: 4444, path: p, method: m, headers: { 'Content-Type': 'application/json' } }, s => { let x = ''; s.on('data', c => x += c); s.on('end', () => res({ status: s.statusCode, body: x })); }); r.setTimeout(t || 30000, () => r.destroy(new Error('t'))); r.on('error', rej); if (d) r.write(d); r.end(); }); }
async function open(w, h) { const rs = await wd('POST', '/session', { capabilities: { alwaysMatch: { pageLoadStrategy: 'none', 'moz:firefoxOptions': { args: ['--headless', '--width=' + w, '--height=' + h] } } } }, 90000); const s = JSON.parse(rs.body).value.sessionId; await login(s); await nav(s, 'http://' + lib.ROUTER + '/cgi-bin/luci/'); await sleep(13000); return s; }
const fileState = () => execSync(`ssh -o ConnectTimeout=10 root@${process.env.SYNC_HOST || '192.0.2.1'} 'cat ${SYNC_FILE}'`, { encoding: 'utf8' }).trim();
const snap = (s, slot) => exec(s, `return (function(){
    var el = document.querySelector('.widget-sticky-note[data-widget-id="${slot}"]');
    if (!el) return 'NO-EL';
    return JSON.stringify({ bg: el.style.background, body: (el.querySelector('.sticky-body')||{}).textContent, sel: (el.querySelector('.sticky-color')||{}).value });
})()`);
const switchColor = (s, slot, color) => exec(s, `return (function(){ var sel=document.querySelector('.widget-sticky-note[data-widget-id="${slot}"] .sticky-color'); sel.value='${color}'; sel.dispatchEvent(new Event('change')); return 'sw'; })()`);
const typeInto = (s, slot, text) => exec(s, `return (function(){ var b=document.querySelector('.widget-sticky-note[data-widget-id="${slot}"] .sticky-body'); b.textContent='${text}'; b.dispatchEvent(new Event('input')); return 't'; })()`);

(async () => {
    await startGecko();
    console.log('[file]', fileState());
    // 1. desktop: slots 1+3, note3 shows its activeColor page
    const d = await open(1100, 800);
    console.log('[1 desktop slot3]', await snap(d, 'sticky-note-3'));
    // 2. switch to GREEN → green page content shows (empty or existing)
    await switchColor(d, 'sticky-note-3', '#7ec8a0');
    await sleep(2500);
    console.log('[2 desktop green page]', await snap(d, 'sticky-note-3'));
    // 3. type on the green page → saved to green key, file persists
    await typeInto(d, 'sticky-note-3', 'G-PAGE');
    await sleep(3500);
    console.log('[3 typed on green]', await snap(d, 'sticky-note-3'));
    console.log('[file after green input]', fileState());
    // 4. close note3 → hidden (closed), content kept
    await exec(d, `return (function(){ var b=document.querySelector('.widget-sticky-note[data-widget-id="sticky-note-3"] .sticky-del'); b.click(); return 'c'; })()`);
    await sleep(3000);
    console.log('[4 desktop after close]', await snap(d, 'sticky-note-3'));
    console.log('[file after close]', fileState());
    await wd('DELETE', '/session/' + d, null, 5000).catch(() => {});
    await finish(d).catch(() => {});
    // 5. mobile: note3 hidden (closed propagated), reopen → green page back
    const m = await open(420, 800);
    console.log('[5 mobile slot3 (closed)]', await snap(m, 'sticky-note-3'));
    await exec(m, `return (function(){ WidgetManager.enable('sticky-note', {id:'sticky-note-3'}); return 'e'; })()`);
    await sleep(3000);
    console.log('[6 mobile reopened slot3]', await snap(m, 'sticky-note-3'));
    await wd('DELETE', '/session/' + m, null, 5000).catch(() => {});
    await finish(m).catch(() => {});
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
