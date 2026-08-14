/* Live verification: enable the net-traffic widget in-page (runtime only),
 * wait for a few update ticks, read the rendered rates. Restores the
 * original widget config from UCI afterwards via ssh.
 * Usage: node probe/net-traffic-live.js */
'use strict';
const lib = require('./lib.js');
const { execSync, execFileSync } = require('child_process');
const fs = require('fs');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

const ROUTER = '192.0.2.1';
const BACKUP = '/tmp/widgets-cfg-backup.json';

(async () => {
    const cfg = execSync(`ssh root@${ROUTER} "uci get desktop.widgets.config"`, { encoding: 'utf8' }).trim();
    fs.writeFileSync(BACKUP, cfg);
    console.log('[probe] backed up original widgets config (' + cfg.length + ' chars -> ' + BACKUP + ')');
    try {
        await startGecko();
        const sid = await newSession();
        await login(sid);
        await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/`);
        await sleep(10000);
        await assertTheme(sid, 'desktop');
        const en = await exec(sid, `return (function(){
            var WM = window.WidgetManager;
            if (!WM) return 'NO WidgetManager';
            var reg = WM.registry && (WM.registry['net-traffic'] ? 'registered' : 'MISSING');
            // Simulate the user's legacy config: iface pinned to dummy0.
            // The widget must auto-correct it to a physical NIC.
            var inst = WM.enable('net-traffic', { x: 200, y: 150, opacity: 0.85, iface: 'dummy0' }, true);
            var i = WM.instances && WM.instances['net-traffic-1'];
            return 'registry=' + reg + ' enable=' + (inst ? inst : 'err') + ' initial-iface=' + (i ? i.data.iface : 'no-inst');
        })()`);
        console.log('[probe] enable:', en);
        await sleep(6000);   // >=3 update ticks (1s each) + auto-correct
        const out = await exec(sid, `return (function(){
            var d=document, r=[];
            var el=d.querySelector('[data-mode="traffic"]');
            if(!el){ r.push('widget el: NOT FOUND'); return r.join(' | '); }
            var rx=el.querySelector('.nt-rx'), tx=el.querySelector('.nt-tx'), iface=el.querySelector('.nt-iface');
            r.push('iface="'+(iface?iface.textContent:'?')+'"');
            r.push('rx="'+(rx?rx.textContent:'?')+'" tx="'+(tx?tx.textContent:'?')+'"');
            return r.join(' | ');
        })()`);
        console.log('[probe] widget state:', out);
        // check whether the auto-correct persisted to UCI before restoring
        const nowCfg = execSync(`ssh root@${ROUTER} "uci get desktop.widgets.config"`, { encoding: 'utf8' }).trim();
        const m = nowCfg.match(/"iface":"([^"]+)"/);
        console.log('[probe] uci iface after auto-correct: ' + (m ? m[1] : '?'));
        // runtime disable — nothing persisted by WM itself unless it saves;
        // we restore the exact UCI config below regardless.
        await exec(sid, `return (function(){try{window.WidgetManager.disable('net-traffic-1');}catch(e){return e.message;}return 1;})()`);
        await finish(sid);
    } finally {
        // Restore via file + execFileSync array args: NO shell interpolation.
        // (Shell-quoting the JSON through ssh previously stripped its quotes
        // and corrupted the config — the whole desktop loses its widgets.)
        execFileSync('scp', ['-q', BACKUP, `root@${ROUTER}:/tmp/widgets-cfg-restore.json`]);
        execFileSync('ssh', [`root@${ROUTER}`, `uci set desktop.widgets.config="$(cat /tmp/widgets-cfg-restore.json)" && uci commit desktop`]);
        console.log('[probe] restored original widgets config');
    }
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
