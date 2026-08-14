/* Diagnose which JS version the desktop shell actually loads.
 * Checks the loaded code for 0.1.0-66 markers (fgOwned in widget.js,
 * dismissAll in tray.js), lists the script URLs, and fetches the files
 * directly — distinguishes "server has old files" from "server has new
 * files but the page HTML points at old ?v= URLs". */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, finish } = lib;

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/`);
    await sleep(10000);

    const r = await exec(sid, `return (function(){
        var out = [];
        var WM = window.WidgetManager;
        var T = window.TrayManager;
        out.push('WidgetManager=' + (WM ? 'yes' : 'no'));
        out.push('wm-new=' + (WM && WM._applyOptionStyles.toString().indexOf('fgOwned') >= 0));
        out.push('tray-new=' + (T && typeof T.dismissAll === 'function'));
        var urls = performance.getEntriesByType('resource')
            .map(function(r) { return r.name; })
            .filter(function(n) { return /(widget|tray|shell|desktop)\.js/.test(n); });
        out.push('scripts=' + urls.join(','));
        return out.join(' | ');
    })()`);
    console.log('[diag]', r);

    const f = await exec(sid, `return (function(){
        var out = [];
        function fetchText(p) {
            return fetch(p).then(function(r) { return r.text(); });
        }
        return fetchText('/luci-static/desktop/version.txt')
            .then(function(v) {
                out.push('version-txt=' + v.trim());
                return fetchText('/luci-static/desktop/js/widget.js');
            })
            .then(function(js) {
                out.push('widget-js-has-fgOwned=' + (js.indexOf('fgOwned') >= 0));
                return fetchText('/luci-static/desktop/js/tray.js');
            })
            .then(function(js) {
                out.push('tray-js-has-dismissAll=' + (js.indexOf('dismissAll') >= 0));
                return out.join(' | ');
            })
            .catch(function(e) { return 'fetch-error: ' + e.message; });
    })()`);
    console.log('[fetch]', f);
    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
