/* Verify the master-track port of A1+A2+A3/A4 (0.1.0-78) on 2.253:
 *   - bell SVG + badge in the DOM (header.htm)
 *   - widget.js has deriveWidgetColors + fgOwned, tray.js has
 *     dismissAll/dismissKey, shell.js has _platformWarns
 *   - net-traffic.js no longer references nlbw; uses /desktop/bandwidth
 *   - the bandwidth endpoint actually answers with phy flags
 *   - if a widget instance is on screen, report its derived --widget-fg */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, finish } = lib;

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/`);
    await sleep(10000);

    const dom = await exec(sid, `return (function(){
        var btn = document.getElementById('btn-notifications');
        var badge = document.getElementById('btn-notifications-badge');
        var out = [];
        out.push('bell=' + (btn ? 'yes' : 'no'));
        out.push('bell-svg=' + (btn && btn.querySelector('svg') ? 'yes' : 'no'));
        out.push('badge=' + (badge ? 'yes' : 'no'));
        out.push('badge-hidden=' + (badge && badge.hidden ? 'yes' : 'no'));
        var insts = document.querySelectorAll('#widget-layer .widget-instance').length;
        out.push('widgets=' + insts);
        if (insts > 0) {
            var el = document.querySelector('#widget-layer .widget-instance');
            var fg = el.style.getPropertyValue('--widget-fg');
            out.push('derived-fg=' + (fg || '(none)'));
        }
        return out.join(' | ');
    })()`);
    console.log('[dom]', dom);

    const src = await exec(sid, `return (function(){
        var out = [];
        function fetchText(p) {
            return fetch(p).then(function(r) { return r.text(); });
        }
        return fetchText('/luci-static/desktop/version.txt')
            .then(function(v) {
                out.push('version=' + v.trim());
                return fetchText('/luci-static/desktop/js/widget.js');
            })
            .then(function(js) {
                out.push('widget-derive=' + (js.indexOf('deriveWidgetColors') >= 0));
                out.push('widget-fgOwned=' + (js.indexOf('fgOwned') >= 0));
                return fetchText('/luci-static/desktop/js/tray.js');
            })
            .then(function(js) {
                out.push('tray-dismissAll=' + (js.indexOf('dismissAll') >= 0));
                out.push('tray-dismissKey=' + (js.indexOf('dismissKey') >= 0));
                return fetchText('/luci-static/desktop/js/shell.js');
            })
            .then(function(js) {
                out.push('shell-platformWarns=' + (js.indexOf('_platformWarns') >= 0));
                return fetchText('/luci-static/desktop/js/widgets/net-traffic.js');
            })
            .then(function(js) {
                out.push('nt-bandwidth=' + (js.indexOf('/admin/desktop/bandwidth') >= 0));
                out.push('nt-nlbw-gone=' + (js.indexOf('nlbw') < 0));
                return fetch('/cgi-bin/luci/admin/desktop/bandwidth')
                    .then(function(r) { return r.json(); })
                    .then(function(bw) {
                        var names = [];
                        var phys = 0;
                        for (var n in bw) { names.push(n); if (bw[n].phy) phys++; }
                        out.push('bw-ifaces=' + names.join(','));
                        out.push('bw-phy-count=' + phys);
                        return out.join(' | ');
                    });
            })
            .catch(function(e) { return 'fetch-error: ' + e.message; });
    })()`);
    console.log('[src]', src);

    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
