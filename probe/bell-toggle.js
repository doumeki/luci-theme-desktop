/* Verify 0.1.0-66:
 *   Part 1 — widget fg re-derive on bg change: enabling with a dark bg
 *            then switching the SAME instance's bg to light must flip the
 *            derived fg dark too (0.1.0-65 kept the old white fg on the
 *            element → text melted into the light card).
 *   Part 2 — bell toggle (Windows notification-center): with toasts on
 *            screen one bell click closes them ALL; with none, clicking is
 *            a no-op; badge untouched; dismissAll never persists dismissKey.
 * Usage: node probe/bell-toggle.js */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, finish } = lib;

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/`);
    await sleep(10000);

    // --- Part 1: fg must re-derive when bg changes on the SAME instance --
    const r1 = await exec(sid, `return (function(){
        var WM = window.WidgetManager;
        if (!WM) return 'NO WidgetManager';
        var out = [];
        WM._instancesOf('net-traffic').forEach(function(iid) { WM.disable(iid); });
        try { WM._preservedConfigs = {}; } catch(e) {}
        WM.enable('net-traffic', { x: 50, y: 50, opacity: 0.85,
            data: { bg: '#0a0e14', accent: '#ffffff' } }, true);
        var ids = WM._instancesOf('net-traffic');
        var inst = WM.instances[ids[ids.length - 1]];
        var el = inst.el;
        out.push('dark-bg fg=' + (el.style.getPropertyValue('--widget-fg') || '(none)'));
        // Settings-panel path: mutate inst.data then rerender (same el)
        inst.data.bg = '#e8e8e8';
        inst._api.rerender();
        out.push('light-bg fg=' + (el.style.getPropertyValue('--widget-fg') || '(none)'));
        out.push('light-bg border=' + (el.style.getPropertyValue('--widget-border') || '(none)'));
        out.push('light-bg tshadow=' + (el.style.getPropertyValue('--widget-text-shadow-color') || '(none)'));
        var title = el.querySelector('.widget-card-title');
        if (title) out.push('titleColor=' + getComputedStyle(title).color);
        var val = el.querySelector('.widget-card-row .value');
        if (val) out.push('valueColor=' + getComputedStyle(val).color);
        // Back to dark: fg must flip again (both directions)
        inst.data.bg = '#0a0e14';
        inst._api.rerender();
        out.push('back-dark fg=' + (el.style.getPropertyValue('--widget-fg') || '(none)'));
        WM.disable(inst.id);
        return out.join(' | ');
    })()`);
    console.log('[fg re-derive]', r1);

    // --- Part 2: bell toggle ---
    const r2 = await exec(sid, `return (function(){
        var out = [], T = window.TrayManager;
        var b = document.getElementById('btn-notifications');
        if (!T || !b) return 'NO tray/bell';
        var count = function() {
            return document.querySelectorAll('.desktop-toast:not(.toast-hiding)').length;
        };
        document.querySelectorAll('.desktop-toast').forEach(function(t) {
            var c = t.querySelector('.toast-close'); if (c) c.click();
        });
        T.notify('toast one', { key: 'k1', title: 'T1' });
        T.notify('toast two', { key: 'k2', title: 'T2' });
        out.push('after-notify=' + count());
        b.click();                     // toggle OFF: close all
        out.push('after-bell-close=' + count());
        b.click();                     // no toasts on screen: no-op
        out.push('after-empty-bell=' + count());
        T.notify('toast three', { key: 'k3', title: 'T3' });
        b.click();                     // toggle OFF again
        out.push('after-second-toggle=' + count());
        return out.join(' | ');
    })()`);
    console.log('[bell toggle]', r2);

    // --- Part 3: dismissAll never persists dismissKey ---
    const r3 = await exec(sid, `return (function(){
        var T = window.TrayManager, out = [];
        var b = document.getElementById('btn-notifications');
        if (!T || !b) return 'NO tray/bell';
        try { localStorage.setItem('desktop.compat_toast_dismissed', '1'); } catch(e) {}
        T.notify('compat msg', { key: 'platform-compat', force: true,
            title: 'Compatibility', dismissKey: 'desktop.compat_toast_dismissed' });
        var shown = document.querySelectorAll('.desktop-toast[data-key="platform-compat"]:not(.toast-hiding)').length;
        b.click();
        var after = document.querySelectorAll('.desktop-toast[data-key="platform-compat"]:not(.toast-hiding)').length;
        out.push('compat-shown=' + shown + ' afterBell=' + after +
            ' flag=' + localStorage.getItem('desktop.compat_toast_dismissed'));
        try { localStorage.removeItem('desktop.compat_toast_dismissed'); } catch(e) {}
        return out.join(' | ');
    })()`);
    console.log('[dismissKey]', r3);

    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
