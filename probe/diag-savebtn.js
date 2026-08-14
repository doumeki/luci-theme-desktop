/* Diag: what does the Lua-runtime system page's save control look like?
 * Usage: PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/diag-savebtn.js */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await assertTheme(sid, 'desktop');
    await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/admin/system/system?embed=1`);
    await sleep(5000);
    console.log('[controls]', await exec(sid, `return (function(){
        var out = {buttons: [], inputs: []};
        document.querySelectorAll('button').forEach(function(b){ out.buttons.push((b.className||'') + ' | ' + (b.id||'') + ' | ' + (b.innerText||'').trim().slice(0,20)); });
        document.querySelectorAll('input[type="submit"], input[type="button"]').forEach(function(i){ out.inputs.push((i.className||'') + ' | ' + (i.id||'') + ' | ' + (i.value||'').slice(0,20)); });
        return JSON.stringify(out);
    })()`));
    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
