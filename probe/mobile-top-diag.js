/* mobile-top-diag.js — 1.1 移动端"顶部未设置密码小点"诊断（2026-08-15）:
 * 窄视口 dump：taskbar 位置/子元素、顶部区域元素、通知/toast/badge 状态。
 * 用法同 runtime-matrix。
 */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, finish } = lib;
const R = () => `http://${lib.ROUTER}`;

function wd(m, p, b, t) {
    return new Promise((res, rej) => {
        const d = b ? JSON.stringify(b) : null;
        const r = require('http').request({ host: '127.0.0.1', port: 4444, path: p, method: m,
            headers: { 'Content-Type': 'application/json' } }, s => {
            let x = ''; s.on('data', c => x += c);
            s.on('end', () => res({ status: s.statusCode, body: x }));
        });
        r.setTimeout(t || 30000, () => r.destroy(new Error('t')));
        r.on('error', rej);
        if (d) r.write(d);
        r.end();
    });
}
async function sess(w, h) {
    const rs = await wd('POST', '/session', { capabilities: { alwaysMatch: { pageLoadStrategy: 'none',
        'moz:firefoxOptions': { args: ['--headless', `--width=${w}`, `--height=${h}`] } } } }, 90000);
    return JSON.parse(rs.body).value.sessionId;
}

(async () => {
    await startGecko();
    const s = await sess(420, 740);
    await login(s);
    await nav(s, `${R()}/cgi-bin/luci/`); await sleep(13000);

    const dump = await exec(s, `return (function(){
        var out = {};
        // 1) taskbar 位置与子元素
        var tb = document.getElementById('taskbar');
        if (tb) {
            var r = tb.getBoundingClientRect();
            out.taskbar = { top: Math.round(r.top), bottom: Math.round(r.bottom), display: getComputedStyle(tb).display };
            out.taskbarKids = Array.prototype.map.call(tb.children, function(c) {
                return c.id + ':' + (getComputedStyle(c).display !== 'none' ? 'vis' : 'hid');
            });
        }
        // 2) 通知相关元素
        ['btn-notifications', 'btn-notifications-badge', 'btn-switcher', 'btn-home', 'btn-start', 'btn-show-desktop'].forEach(function(id) {
            var el = document.getElementById(id);
            if (el) {
                var er = el.getBoundingClientRect();
                out[id] = { vis: getComputedStyle(el).display !== 'none' && er.width > 0,
                    top: Math.round(er.top), cls: el.className };
            }
        });
        // 3) toast
        var toasts = [];
        document.querySelectorAll('.desktop-toast').forEach(function(t) {
            var tr = t.getBoundingClientRect();
            toasts.push({ key: t.getAttribute('data-key'), msg: (t.querySelector('.toast-msg') || {}).textContent || '',
                top: Math.round(tr.top), vis: getComputedStyle(t).display !== 'none' && !t.classList.contains('toast-hiding') });
        });
        out.toasts = toasts;
        // 4) 视口顶部 120px 内的可见元素（找"小点"）
        var topEls = [];
        document.querySelectorAll('body *').forEach(function(el) {
            if (el.children.length) return;
            var er = el.getBoundingClientRect();
            if (er.width > 0 && er.height > 0 && er.top < 120 && er.width <= 40) {
                var cs = getComputedStyle(el);
                if (cs.display !== 'none' && cs.visibility !== 'hidden') {
                    topEls.push({ tag: el.tagName, cls: (el.className || '').toString().slice(0, 40),
                        txt: (el.textContent || '').slice(0, 20), top: Math.round(er.top), w: Math.round(er.width), h: Math.round(er.height) });
                }
            }
        });
        out.smallTopEls = topEls.slice(0, 20);
        return JSON.stringify(out);
    })()`);
    console.log('[dump] ' + dump);

    // 顶部区域截图式文本 dump：body 前 400px 的文本层
    const topText = await exec(s, `return (function(){
        var out = [];
        document.querySelectorAll('body > *').forEach(function(el) {
            var er = el.getBoundingClientRect();
            if (er.width > 0 && er.height > 0 && er.top < 200) {
                out.push((el.id || el.tagName) + '@' + Math.round(er.top) + 'px');
            }
        });
        return JSON.stringify(out);
    })()`);
    console.log('[body-top-level] ' + topText);

    await wd('DELETE', '/session/' + s, null, 5000).catch(() => {});
    await finish(s).catch(() => {});
    console.log('===== done =====');
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
