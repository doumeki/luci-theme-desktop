/* Diag: route resolution for /admin/desktop/changes/{revert,apply,confirm} */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await assertTheme(sid, 'desktop');
    const R = `http://${lib.ROUTER}`;
    for (const p of ['/cgi-bin/luci/admin/desktop/changes',
                     '/cgi-bin/luci/admin/desktop/changes/revert',
                     '/cgi-bin/luci/admin/desktop/changes/apply',
                     '/cgi-bin/luci/admin/desktop/changes/confirm']) {
        await nav(sid, R + p); await sleep(2500);
        const dump = await exec(sid, `return (function(){
            var t = document.body ? (document.body.innerText || '').trim().slice(0, 60) : '';
            var isJSON = (document.body && document.body.firstChild && document.body.firstChild.nodeType === 3);
            return JSON.stringify({url: location.pathname + location.search, text: t, raw: isJSON ? document.body.firstChild.textContent.slice(0,60) : null});
        })()`);
        console.log('[' + p.split('/').pop() + ']', dump);
    }
    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
