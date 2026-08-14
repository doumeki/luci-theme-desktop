/* Verify the toast-count badge (0.1.0-79): notify() → badge shows the
 * on-screen toast count (max with _count); dismissAll → falls back. */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, finish } = lib;

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/`);
    await sleep(10000);

    const badgeState = () => exec(sid, `return (function(){
        var b = document.getElementById('btn-notifications-badge');
        return 'badge=' + (b && !b.hidden ? b.textContent : 'hidden') +
               ' | toasts=' + document.querySelectorAll('.desktop-toast:not(.toast-hiding)').length;
    })()`);

    console.log('[init]', await badgeState());

    await exec(sid, `return (function(){
        window.TrayManager.notify('probe toast 1', { title: 'T1', key: 'probe-1' });
        window.TrayManager.notify('probe toast 2', { title: 'T2', key: 'probe-2' });
        return 'notified';
    })()`);
    await sleep(500);
    console.log('[after-2-toasts]', await badgeState());

    await exec(sid, `return (function(){
        window.TrayManager.dismissAll();
        return 'dismissed';
    })()`);
    await sleep(500);
    console.log('[after-dismissAll]', await badgeState());

    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
