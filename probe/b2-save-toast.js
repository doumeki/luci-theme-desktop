/* B2: cbi-save interceptor — saving inside a WM window must surface the
 * changes toast ~immediately (postMessage → 1.5s re-check), not after the
 * 10s poll. Also covers the legacy-LuCI input.cbi-button-save selector.
 * Usage: PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *        PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/b2-save-toast.js
 */
'use strict';
const { execSync } = require('child_process');
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    await assertTheme(sid, 'desktop');
    const R = `http://${lib.ROUTER}`;
    await nav(sid, `${R}/cgi-bin/luci/`); await sleep(8000);

    await exec(sid, `return (function(){ WM.open('/cgi-bin/luci/admin/system/system', 'S'); return 'opened'; })()`);
    await sleep(6000);
    const t0 = Date.now();
    const save = await exec(sid, `return (function(){
        var f = document.querySelector('.window iframe');
        if (!f) return 'no-iframe';
        var d = f.contentDocument;
        var sels = d.querySelectorAll('select');
        var sel = null;
        for (var i = 0; i < sels.length; i++) { if (sels[i].id.indexOf('_lang') !== -1) { sel = sels[i]; break; } }
        if (!sel) return 'no-sel';
        sel.value = (sel.value === 'zh_cn') ? 'en' : 'zh_cn';
        var b = d.querySelector('input.cbi-button-save, button.cbi-button-save');
        if (!b) return 'no-save-btn';
        b.click();
        return 'saved';
    })()`);
    console.log('[save]', save);
    let toast = 'none', ms = 0;
    for (let i = 0; i < 20; i++) {
        toast = await exec(sid, `return (function(){ var t = document.querySelector('.desktop-toast[data-key="changes"]'); return t ? 'PRESENT' : 'none'; })()`);
        ms = Date.now() - t0;
        if (toast === 'PRESENT') break;
        await sleep(300);
    }
    console.log('[toast]', toast, '| latency', (ms / 1000).toFixed(1) + 's', '(expect PRESENT < 4s — interceptor, not the 10s poll)');
    const ok = toast === 'PRESENT' && ms < 4000;
    console.log(ok ? '== b2-save-toast PASS' : '== b2-save-toast FAIL');
    try { execSync(`ssh -i ~/.ssh/id_ed253 root@192.0.2.1 'uci revert luci' 2>/dev/null; true`); } catch (e) {}
    try { execSync(`ssh root@192.0.2.1 'uci revert luci' 2>/dev/null; true`); } catch (e) {}
    await finish(sid);
    process.exit(ok ? 0 : 1);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
