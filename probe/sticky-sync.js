/* Sticky-note full behavior test (v3 semantics):
 *  1. 3-slot cap: 4th enable is rejected (silent, no error)
 *  2. 7-color independent notes: switching color keeps each color's text
 *  3. Cross-view: desktop-created notes reconcile on mobile with same
 *     count + content; mobile edit syncs back to desktop
 *  4. ✕ close PRESERVES content (re-enable restores it)
 *  5. Clear data is the ONLY deletion (shared entry removed; other view
 *     reconciles the instance away)
 * Cleans all sticky data before and after (bash probe/clean-sticky.sh).
 * Usage: PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *        PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/sticky-sync.js   (legacy)
 *        node probe/sticky-sync.js                                 (1.1)
 */
'use strict';
const { execSync } = require('child_process');
const http = require('http');
const path = require('path');
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, login, finish } = lib;

function wd(m, p, b, t) { return new Promise((res, rej) => { const d = b ? JSON.stringify(b) : null; const r = http.request({ host: '127.0.0.1', port: 4444, path: p, method: m, headers: { 'Content-Type': 'application/json' } }, s => { let x = ''; s.on('data', c => x += c); s.on('end', () => res({ status: s.statusCode, body: x })); }); r.setTimeout(t || 30000, () => r.destroy(new Error('t'))); r.on('error', rej); if (d) r.write(d); r.end(); }); }
async function sess(w, h) { const rs = await wd('POST', '/session', { capabilities: { alwaysMatch: { pageLoadStrategy: 'none', 'moz:firefoxOptions': { args: ['--headless', `--width=${w}`, `--height=${h}`] } } } }, 90000); return JSON.parse(rs.body).value.sessionId; }

const TARGET = (process.env.PROBE_ROUTER || '192.0.2.1').endsWith('253') ? '253' : '1.1';
const CLEAN = path.join(__dirname, 'clean-sticky.sh');
const clean = () => { try { execSync(`bash ${CLEAN} ${TARGET}`, { stdio: 'ignore' }); } catch (e) {} };

const SYNC_DUMP = `return (function(){
    var c = JSON.parse(document.getElementById('desktop-config').textContent);
    var m = c.stickysync || {};
    var out = { entries: Object.keys(m).length };
    var insts = [];
    WidgetManager._instancesOf('sticky-note').forEach(function(iid){
        var inst = WidgetManager.instances[iid];
        var e = m[inst.data.sharedId || ''] || {};
        insts.push({ iid: iid, sid: (inst.data.sharedId || '').slice(0, 12),
                     screen: (inst.el.querySelector('.sticky-body') || {}).textContent || '',
                     yellow: (e.notes || {})['#f9e74a'] || '', blue: (e.notes || {})['#6eb5f7'] || '' });
    });
    out.instances = insts;
    return JSON.stringify(out);
})()`;

let failures = 0;
function check(label, got, want) {
    const ok = got === want;
    if (!ok) failures++;
    console.log((ok ? '  PASS ' : '  FAIL ') + label + (ok ? '' : `  (got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`));
}

(async () => {
    clean();   // pre-clean
    await startGecko();
    const R = `http://${lib.ROUTER}`;

    // ===== Desktop: create 3 notes with distinct 2-color content =====
    const d = await sess(1600, 900);
    await login(d);
    await nav(d, `${R}/cgi-bin/luci/`); await sleep(9000);
    for (let n = 1; n <= 3; n++) {
        await exec(d, `return (function(){ WidgetManager.enable('sticky-note', {}, false); return 'ok'; })()`);
        await sleep(1200);
        await exec(d, `return (function(){
            var els = document.querySelectorAll('.widget-sticky-note');
            var el = els[els.length - 1];
            var b = el.querySelector('.sticky-body');
            b.textContent = 'D${n}Y';
            b.dispatchEvent(new Event('input')); b.dispatchEvent(new Event('blur'));
            var sel = el.querySelector('.sticky-color'); sel.value = '#6eb5f7'; sel.dispatchEvent(new Event('change'));
            return 'sw';
        })()`);
        await sleep(1200);
        await exec(d, `return (function(){
            var els = document.querySelectorAll('.widget-sticky-note');
            var el = els[els.length - 1];
            var b = el.querySelector('.sticky-body');
            b.textContent = 'D${n}B';
            b.dispatchEvent(new Event('input')); b.dispatchEvent(new Event('blur'));
            return 'tb';
        })()`);
        await sleep(1200);
    }
    let s = JSON.parse(await exec(d, SYNC_DUMP));
    check('desktop: 3 entries', s.entries, 3);
    check('desktop: 3 instances', s.instances.length, 3);
    check('desktop: note1 yellow', s.instances[0].yellow, 'D1Y');
    check('desktop: note3 blue kept', s.instances[2].blue, 'D3B');

    // 4th enable must be silently rejected (3-slot cap)
    await exec(d, `return (function(){ WidgetManager.enable('sticky-note', {}, false); return 'ok'; })()`);
    await sleep(1200);
    s = JSON.parse(await exec(d, SYNC_DUMP));
    check('desktop: 4th rejected (still 3)', s.instances.length, 3);
    check('desktop: entries stable', s.entries, 3);

    // ✕ close preserves content
    await exec(d, `return (function(){ WidgetManager.disable('sticky-note-1'); return 'closed'; })()`);
    await sleep(1200);
    s = JSON.parse(await exec(d, SYNC_DUMP));
    check('close: entry preserved', s.entries, 3);
    // re-enable restores it
    await exec(d, `return (function(){ WidgetManager.enable('sticky-note', {id:'sticky-note-1'}, false); return 're'; })()`);
    await sleep(1500);
    s = JSON.parse(await exec(d, SYNC_DUMP));
    const restored = s.instances.some(i => i.iid === 'sticky-note-1' && i.yellow === 'D1Y' && i.blue === 'D1B');
    check('re-enable: both colors restored', restored, true);

    // Clear = real delete
    await exec(d, `return (function(){ WidgetManager.disable('sticky-note-1'); var ids=Object.keys(WidgetManager._preservedConfigs||{}).filter(function(k){return k.indexOf('sticky-note')===0;}); ids.forEach(function(i){ WidgetManager.clearPreserved(i); }); return 'cleared'; })()`);
    await sleep(1200);
    s = JSON.parse(await exec(d, SYNC_DUMP));
    check('clear: entry removed (2 left)', s.entries, 2);
    await wd('DELETE', '/session/' + d, null, 5000).catch(() => {});

    // ===== Mobile: reconcile shows the same 2 notes =====
    const m = await sess(420, 800);
    await login(m);
    await nav(m, `${R}/cgi-bin/luci/`); await sleep(14000);
    s = JSON.parse(await exec(m, SYNC_DUMP));
    check('mobile: 2 instances', s.instances.length, 2);
    check('mobile: entries 2', s.entries, 2);
    check('mobile: sees D2Y', s.instances.some(i => i.yellow === 'D2Y'), true);
    check('mobile: sees D3B', s.instances.some(i => i.blue === 'D3B'), true);
    // edit note2 on mobile → shared store
    await exec(m, `return (function(){
        var t = null;
        WidgetManager._instancesOf('sticky-note').forEach(function(iid){ var ins = WidgetManager.instances[iid]; if (ins.data && ins.data.sharedId) { var c=JSON.parse(document.getElementById('desktop-config').textContent); var e=(c.stickysync||{})[ins.data.sharedId]||{}; if (e.notes && e.notes['#f9e74a'] === 'D2Y') t = ins; } });
        if (!t) return 'no-D2';
        // switch to yellow first — the note's active color was blue from
        // creation (desktop wrote yellow then switched to blue)
        var sel = t.el.querySelector('.sticky-color'); sel.value = '#f9e74a'; sel.dispatchEvent(new Event('change'));
        var b = t.el.querySelector('.sticky-body'); b.textContent = 'M2Y-edit'; b.dispatchEvent(new Event('input')); b.dispatchEvent(new Event('blur'));
        return 'edited';
    })()`);
    await sleep(1500);
    s = JSON.parse(await exec(m, SYNC_DUMP));
    console.log('  [diag mobile after edit]', JSON.stringify(s.instances.map(i => ({iid: i.iid, y: i.yellow, b: i.blue}))));
    check('mobile edit: store updated', s.instances.some(i => i.yellow === 'M2Y-edit'), true);
    await wd('DELETE', '/session/' + m, null, 5000).catch(() => {});

    // ===== Desktop again: sees mobile edit =====
    const d2 = await sess(1600, 900);
    await login(d2);
    await nav(d2, `${R}/cgi-bin/luci/`); await sleep(11000);
    s = JSON.parse(await exec(d2, SYNC_DUMP));
    check('desktop again: sees M2Y-edit', s.instances.some(i => i.yellow === 'M2Y-edit'), true);
    await wd('DELETE', '/session/' + d2, null, 5000).catch(() => {});

    await finish(m).catch(() => {});
    clean();   // post-clean
    console.log(failures === 0 ? '== sticky-sync ALL PASS' : `== sticky-sync ${failures} FAILED`);
    process.exit(failures === 0 ? 0 : 1);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
