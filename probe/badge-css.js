/* Verify the notif-badge CSS renders correctly in both states
 * (badge span exists, hidden→shown, styling applied).
 * Usage: node probe/badge-css.js */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, finish } = lib;

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/`);
    await sleep(9000);
    const r = await exec(sid, `return (function(){
        var bg = document.getElementById('btn-notifications-badge');
        if (!bg) return 'NO badge';
        var out = ['default: hidden=' + bg.hidden];
        bg.hidden = false; bg.textContent = '3';
        var cs = getComputedStyle(bg);
        out.push('shown: display=' + cs.display + ' bg=' + cs.backgroundColor +
                 ' color=' + cs.color + ' radius=' + cs.borderRadius +
                 ' size=' + cs.width + 'x' + cs.height);
        bg.hidden = true; bg.textContent = '';
        out.push('hidden-again: display=' + getComputedStyle(bg).display);
        return out.join(' | ');
    })()`);
    console.log('[badge-css]', r);
    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
