/* sticky-store-probe.js — live check of the debounced+flushed sticky-note
 * write path (0.1.0-102/124):
 *   1. read slot-1's current text (original content)
 *   2. setDebounce(5000) via the test hook, append a marker, dispatch input
 *   3. RELOAD IMMEDIATELY — inside the debounce window: only the pagehide
 *      sync flush can persist the write (debounce never fired)
 *   4. verify the marker survived the reload
 *   5. restore the original text, flush, reload, verify clean
 * Restores user content exactly — safe to re-run.
 * Usage (theme git root):
 *   node probe/sticky-store-probe.js                    # 192.0.2.1
 *   PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 \
 *     PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/sticky-store-probe.js
 */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, finish } = lib;
const R = () => `http://${lib.ROUTER}`;

const MARK = '∎STORE∎';
const SLOT = 'sticky-note-1';

function wd(m, p, b, t) {
    return new Promise((res, rej) => {
        const d = b ? JSON.stringify(b) : null;
        const r = require('http').request({ host: '127.0.0.1', port: 4444, path: p, method: m,
            headers: { 'Content-Type': 'application/json' } }, s => {
            let x = ''; s.on('data', c => x += c);
            s.on('end', () => res({ status: s.statusCode, body: x }));
        });
        r.setTimeout(t || 30000, () => r.destroy(new Error('t')));
        r.on('error', rej);
        if (d) r.write(d);
        r.end();
    });
}
async function sess(w, h) {
    const rs = await wd('POST', '/session', { capabilities: { alwaysMatch: { pageLoadStrategy: 'none',
        'moz:firefoxOptions': { args: ['--headless', `--width=${w}`, `--height=${h}`] } } } }, 90000);
    return JSON.parse(rs.body).value.sessionId;
}
const bodyText = (s) => exec(s, `return (function(){
    var el = document.querySelector('.widget-sticky-note[data-widget-id="${SLOT}"] .sticky-body');
    return el ? el.textContent : null;
})()`);
const typeNote = (s, txt) => exec(s, `return (function(){
    var el = document.querySelector('.widget-sticky-note[data-widget-id="${SLOT}"] .sticky-body');
    if (!el) return 'NO-EL';
    el.textContent = ${JSON.stringify(txt)};
    el.dispatchEvent(new Event('input'));
    return 'typed';
})()`);
const setDebounce = (s, ms) => exec(s, `return (function(){
    if (!window.__stickynoteStore) return 'NO-HOOK';
    window.__stickynoteStore.setDebounce(${ms});
    return 'debounce=' + ${ms};
})()`);
const flushStore = (s) => exec(s, `return (function(){
    if (!window.__stickynoteStore) return 'NO-HOOK';
    window.__stickynoteStore.flush();
    return 'flushed';
})()`);

(async () => {
    await startGecko();
    const s = await sess(1400, 900);
    await login(s);
    await nav(s, `${R()}/cgi-bin/luci/`); await sleep(13000);

    const orig = await bodyText(s);
    if (orig === null || orig === 'NO-EL') { console.log('== slot-1 missing — abort (no user data touched)'); await finish(s).catch(()=>{}); process.exit(2); }
    console.log('[orig] ' + JSON.stringify(orig));

    // 1) fast-reload flush path: debounce stretched to 5s so ONLY the
    //    pagehide flush can persist the marker
    await setDebounce(s, 5000);
    console.log('[type] ' + await typeNote(s, orig + MARK));
    await nav(s, `${R()}/cgi-bin/luci/`); await sleep(13000);   // reload inside the window
    let after = await bodyText(s);
    const flushed = after !== null && after.indexOf(MARK) !== -1;
    console.log('[after fast reload] marker=' + (flushed ? 'PRESENT' : 'LOST') + ' text=' + JSON.stringify(after));
    console.log(flushed ? '== fast-reload flush PASS' : '== fast-reload flush FAIL');

    // 2) restore the original content (normal debounced path + explicit flush)
    await setDebounce(s, 500);
    await typeNote(s, orig);
    await flushStore(s);
    await sleep(800);
    await nav(s, `${R()}/cgi-bin/luci/`); await sleep(13000);
    const restored = await bodyText(s);
    const clean = restored === orig;
    console.log('[restored] clean=' + clean + ' text=' + JSON.stringify(restored));
    console.log(clean ? '== restore PASS (user content intact)' : '== restore FAIL');

    await wd('DELETE', '/session/' + s, null, 5000).catch(() => {});
    await finish(s).catch(() => {});
    process.exit(flushed && clean ? 0 : 1);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
