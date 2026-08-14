/* Verify 0.1.0-61 on 192.0.2.1:
 *  1. btn-notifications renders a Win10-style SVG bubble (no more ▲)
 *  2. platform-compat toast: closing ✕ persists localStorage dismissal;
 *     after reload the toast does not reappear
 *  3. net-traffic iface picker sorts physical NICs first — dummy0 last
 * Usage: node probe/ui-61.js */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/`);
    await sleep(10000);
    await assertTheme(sid, 'desktop');

    // --- 1. notification icon -------------------------------------------------
    const icon = await exec(sid, `return (function(){
        var b = document.getElementById('btn-notifications');
        if (!b) return 'NO btn-notifications';
        var svg = b.querySelector('svg');
        var hasTri = b.textContent.indexOf('▲') !== -1;
        return 'svg=' + (svg ? 'yes' : 'NO') + ' tri=' + hasTri + ' inner=' + b.innerHTML.slice(0, 60);
    })()`);
    console.log('[1] notification icon:', icon);

    // --- 2. compat toast dismiss persistence ----------------------------------
    // Clear any prior dismissal, then trigger the boot probe.
    const boot = await exec(sid, `return (function(){
        try { localStorage.removeItem('desktop.compat_toast_dismissed'); } catch(e) {}
        if (!window.LuCIDesktop || !LuCIDesktop.probePlatform) return 'NO probePlatform';
        LuCIDesktop.probePlatform();
        return 'probePlatform called';
    })()`);
    console.log('[2] boot:', boot);
    await sleep(3000);
    const shown = await exec(sid, `return (function(){
        var t = document.querySelector('.desktop-toast[data-key="platform-compat"]');
        return t ? 'toast VISIBLE msg="' + (t.querySelector('.toast-msg') || {}).textContent + '"'
                 : 'toast NOT shown (no warns on this device?)';
    })()`);
    console.log('[2] toast after clear+probe:', shown);

    if (shown.indexOf('toast VISIBLE') === 0) {
        // Click ✕ → localStorage flag must be set
        const closed = await exec(sid, `return (function(){
            var t = document.querySelector('.desktop-toast[data-key="platform-compat"]');
            if (!t) return 'toast gone already';
            var btn = t.querySelector('.toast-close');
            btn.click();
            return 'flag=' + localStorage.getItem('desktop.compat_toast_dismissed');
        })()`);
        console.log('[2] after ✕:', closed);
        await sleep(500);
        // Reload the page — toast must NOT reappear
        await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/`);
        await sleep(10000);
        const again = await exec(sid, `return (function(){
            var t = document.querySelector('.desktop-toast[data-key="platform-compat"]');
            return t ? 'toast REAPPEARED (BUG)' : 'toast stays dismissed after reload: OK';
        })()`);
        console.log('[2] after reload:', again);
    }

    // --- 3. iface picker order: physical first, dummy0 last -------------------
    const kick = await exec(sid, `return (function(){
        var WM = window.WidgetManager;
        var def = WM && WM.registry && WM.registry['net-traffic'];
        if (!def) return 'NO net-traffic registry';
        var lo = def.options && def.options.iface && def.options.iface.loadOptions;
        if (!lo) return 'NO loadOptions';
        window.__ifaceOrder = 'pending';
        Promise.resolve(lo()).then(function(o) {
            window.__ifaceOrder = o ? Object.keys(o).join(',') : 'null';
        });
        return 'kicked';
    })()`);
    console.log('[3] kick:', kick);
    await sleep(2500);
    const order = await exec(sid, `return (function(){
        var v = window.__ifaceOrder;
        if (v === undefined) return 'probe var missing';
        if (v === 'pending') return 'still pending';
        if (v === 'null') return 'loadOptions returned null';
        var names = v.split(',');
        var dummyLast = names.indexOf('dummy0') === names.length - 1;
        var phyFirst = false;
        if (names.length && names[0]) phyFirst = /eth|enp|lan|wan/i.test(names[0]);
        return 'order=[' + v + '] dummy0Last=' + dummyLast + ' first=' + names[0];
    })()`);
    console.log('[3] iface order:', order);

    // Restore localStorage so the user still sees the toast once if
    // this probe fired it on their device (their own dismissal state
    // was cleared above).
    await exec(sid, `return (function(){
        try { localStorage.removeItem('desktop.compat_toast_dismissed'); } catch(e) {}
        return 1;
    })()`);
    console.log('[4] probe-level localStorage reset (user sees toast again once)');

    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
