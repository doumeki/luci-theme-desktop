/* mobile-checkbox (0.1.0-95): the ≤480px cascade rule must NOT stretch
 * checkboxes. Headless firefox can't produce an innerWidth ≤480 (it floors
 * at ~500), so this is a two-part check:
 *  1. STATIC: the media-query selector excludes checkbox/radio/color/range/
 *     submit (a bare `input` selector stretched the checkbox — the bug)
 *  2. LIVE: checkboxes render 16x16 at the smallest reachable viewport
 * Usage: PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *        PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/mobile-checkbox.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, finish } = lib;

(async () => {
    // 1) static: the 480px rule must exclude non-text inputs
    const css = fs.readFileSync(path.join(__dirname, '..', 'files', 'htdocs', 'css', 'cascade.css'), 'utf8');
    const m = css.match(/@media screen and \(max-width: 480px\) \{([\s\S]*?)\n\}/);
    const block = m ? m[1] : '';
    const rule = block.match(/\.cbi-value > \.cbi-value-field > div > input[^{]*\{/);
    const sel = rule ? rule[0] : '';
    const okSel = sel.indexOf(':not([type="checkbox"])') !== -1 &&
                  sel.indexOf(':not([type="radio"])') !== -1;
    console.log('[480 rule selector]', sel.trim().slice(0, 90));
    console.log('[excludes checkbox/radio]', okSel ? 'yes' : 'NO');

    // 2) live sanity at smallest reachable viewport
    await startGecko();
    const sid = await newSession();
    await login(sid);
    const R = `http://${lib.ROUTER}`;
    await nav(sid, `${R}/cgi-bin/luci/admin/network/firewall?embed=1`); await sleep(6000);
    const r = await exec(sid, `return (function(){
        var cbs = [];
        document.querySelectorAll('input[type="checkbox"]').forEach(function(cb){ var r = cb.getBoundingClientRect(); cbs.push(Math.round(r.width) + 'x' + Math.round(r.height)); });
        return JSON.stringify({ vw: window.innerWidth, cbs: cbs });
    })()`);
    const d = JSON.parse(r);
    console.log('[viewport]', d.vw, '| [checkboxes]', JSON.stringify(d.cbs));
    const okLive = d.cbs.length > 0 && d.cbs.every(c => c === '16x16');
    const ok = okSel && okLive;
    console.log(ok ? '== mobile-checkbox PASS' : '== mobile-checkbox FAIL');
    await finish(sid);
    process.exit(ok ? 0 : 1);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
