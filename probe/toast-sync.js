/* Verify A4 (master 0.1.0-83): the on-screen "Unsaved Changes: N" toast
 * stays in sync with the server. Deltas are GLOBAL on this platform
 * (/tmp/.uci), so ssh-injected uci deltas are visible to the shell's
 * uci_changes poll:
 *  1. inject 2 deltas (luci + system) via ssh → toast "Unsaved Changes: 2"
 *  2. revert system only → poll updates the SAME toast to ": 1" (updateMessage)
 *  3. revert luci → count 0 → toast dismissed (dismiss) + saved toast
 *  4. verify no pending deltas remain
 * Usage: PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *        PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/toast-sync.js
 */
'use strict';
const lib = require('./lib.js');
const { execSync } = require('child_process');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

const HOST = () => process.env.PROBE_SSH;
const KEY = () => process.env.PROBE_SSH_KEY ? `-i ${process.env.PROBE_SSH_KEY}` : '';
const ssh = cmd => execSync(`ssh ${KEY()} root@${HOST()} ${JSON.stringify(cmd)}`, { encoding: 'utf8' });

const CHANGES_TOAST = "return (function(){ var t = document.querySelector('.desktop-toast[data-key=\"changes\"]:not(.toast-hiding)'); if (!t) return 'no-toast'; return 'msg=' + ((t.querySelector('.toast-msg')||{}).innerText || ''); })()";
const TOAST_KEYS = "return (function(){ var a = []; document.querySelectorAll('.desktop-toast:not(.toast-hiding)').forEach(function(t){ a.push(t.getAttribute('data-key')); }); return JSON.stringify(a); })()";

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await assertTheme(sid, 'desktop');
    await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/`);
    await sleep(8000);

    // 1) two deltas across two configs
    ssh('uci set luci.main.lang=zh_cn');
    ssh('uci set system.@system[0].hostname=probe-test');
    console.log('[deltas-injected]', JSON.stringify(ssh('uci changes').trim()));
    await sleep(13000); // poll
    console.log('[toast@2]', await exec(sid, CHANGES_TOAST), '(expect msg=Unsaved Changes: 2)');

    // 2) drop one config → count 1 → same toast updates to :1
    ssh('uci revert system');
    await sleep(13000); // poll
    console.log('[toast@1]', await exec(sid, CHANGES_TOAST), '(expect msg=Unsaved Changes: 1)');

    // 3) drop the last config → toast dismissed + saved toast
    ssh('uci revert luci');
    await sleep(13000); // poll
    console.log('[toasts-after-clear]', await exec(sid, TOAST_KEYS), '(expect no changes toast)');
    console.log('[pending-deltas]', JSON.stringify(ssh('uci changes').trim()), '(expect empty)');

    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
