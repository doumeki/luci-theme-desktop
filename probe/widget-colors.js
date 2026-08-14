/* Verify 0.1.0-64 widget color derivation + bell compat re-pop:
 *   1. dark bg  → derived fg white, dark text-shadow, dark border
 *   2. light bg → derived fg dark, WHITE text-shadow, light border
 *   3. user accent on light bg → accent wins, fg still derived
 *   4. system-info values follow the accent (no more fixed #8ab4ff)
 *   5. bell re-pops the compat toast after permanent dismiss
 * Usage: node probe/widget-colors.js */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, finish } = lib;

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/`);
    await sleep(10000);

    // --- widget color derivation ------------------------------------------
    const r = await exec(sid, `return (function(){
        var WM = window.WidgetManager, out = [];
        if (!WM) return 'NO WidgetManager';
        // Clear preserved configs so the given cfg actually wins (the
        // user's real saved accent/bg would otherwise override it).
        // Single-instance types that are already active are skipped by
        // enable() — disable them first so the probe instance is created.
        // enable(..., true) = _skipSave: never write probe configs to UCI.
        function probe(typeId, opts) {
            WM._instancesOf(typeId).forEach(function(iid) { WM.disable(iid); });
            try { WM._preservedConfigs = {}; } catch(e) {}
            // Options live in cfg.data (the real settings-panel shape);
            // enable() does not return the id — grab the newest instance.
            WM.enable(typeId, { x: 50, y: 50, opacity: 0.85, data: opts }, true);
            var ids = WM._instancesOf(typeId);
            var id = ids[ids.length - 1];
            if (!id || !WM.instances[id]) return 'enable-failed';
            var el = WM.instances[id].el;
            var s = el.style;
            var res = "type=" + typeId + " bg=" + opts.bg;
            res += ' fg=' + (s.getPropertyValue('--widget-fg') || '(theme)');
            res += ' accentVar=' + (s.getPropertyValue('--widget-accent') || '(none→follows-fg)');
            res += ' border=' + (s.getPropertyValue('--widget-border') || '(theme)');
            res += ' tshadow=' + (s.getPropertyValue('--widget-text-shadow-color') || '(theme)');
            var title = el.querySelector('.widget-card-title, .widget-sysinfo-title');
            var val = el.querySelector('.widget-card-row .value, .widget-sysinfo-row .value');
            if (title) res += ' titleColor=' + getComputedStyle(title).color;
            if (val) res += ' valueColor=' + getComputedStyle(val).color;
            WM.disable(id);
            return res;
        }
        out.push(probe("net-traffic", { bg: '#0a0e14', accent: '#ffffff' }));
        out.push(probe("net-traffic", { bg: '#e8e8e8', accent: '#ffffff' }));
        out.push(probe("net-traffic", { bg: '#e8e8e8', accent: '#ff0000' }));
        out.push(probe("system-info", { bg: '#e8e8e8', accent: '#ffffff' }));
        return out.join(' | ');
    })()`);
    console.log('[widget colors]', r);

    // --- bell re-pops compat toast after permanent dismiss ----------------
    const b1 = await exec(sid, `return (function(){
        try { localStorage.setItem('desktop.compat_toast_dismissed', '1'); } catch(e) {}
        var b = document.getElementById('btn-notifications');
        if (!b) return 'NO btn';
        document.querySelectorAll('.desktop-toast').forEach(function(t) {
            var c = t.querySelector('.toast-close'); if (c) c.click();
        });
        b.click();
        return 'dismissed + bell clicked';
    })()`);
    console.log('[bell]', b1);
    await sleep(1200);
    const b2 = await exec(sid, `return (function(){
        var out = [];
        var ts = document.querySelectorAll('.desktop-toast[data-key="platform-compat"]');
        out.push('compat-toasts=' + ts.length);
        if (ts.length) {
            var msg = ts[0].querySelector('.toast-msg');
            out.push('msg=' + (msg ? msg.textContent : '?'));
        }
        out.push('dismissFlag=' + localStorage.getItem('desktop.compat_toast_dismissed'));
        return out.join(' | ');
    })()`);
    console.log('[bell after]', b2);
    await exec(sid, `return (function(){
        try { localStorage.removeItem('desktop.compat_toast_dismissed'); } catch(e) {}
        return 1;
    })()`);
    console.log('[cleanup] probe localStorage reset (auto-nag restored)');

    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
