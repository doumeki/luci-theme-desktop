#!/usr/bin/env node
/* Desktop Theme — Headless Test Runner (Marionette)
 *
 * Drives plain `firefox --headless --marionette` with a file:// test page.
 * Simple: kill stale firefox (abort if it can't be killed), start fresh,
 * poll the page for results, done. No warm-up, no retries.
 */
const { spawn, execSync } = require('child_process');
const net = require('net');
const path = require('path');
const fs = require('fs');

// Kill all firefox; throw if anything survives — a half-dead instance
// holding :2828 would make the fresh spawn hang. Abort instead.
function killFirefox() {
    try { execSync('pkill -9 -x firefox 2>/dev/null; true'); } catch(e) {}
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
        try { execSync('pkill -0 -x firefox 2>/dev/null'); } catch(e) { return; }
        execSync('sleep 0.2');
    }
    throw new Error('firefox cannot be killed, aborting');
}

const THEME_DIR = path.resolve(__dirname, '..');
const URL = 'file://' + path.join(THEME_DIR, 'tests/js/test-runner.html');
const MPORT = 2828;

// ===== Marionette client =====
let nextId = 1;
const pending = {};

function sendCmd(sock, method, params, timeoutMs) {
    const id = nextId++;
    const msg = JSON.stringify([0, id, method, params || {}]);
    sock.write(msg.length + ':' + msg);
    return new Promise((resolve, reject) => {
        pending[id] = { resolve, reject };
        setTimeout(() => { if (pending[id]) { delete pending[id]; reject(new Error('cmd timeout: ' + method)); } }, timeoutMs || 40000);
    });
}

function connect() {
    return new Promise((resolve, reject) => {
        const sock = net.createConnection({ port: MPORT, host: '127.0.0.1' });
        let buf = '';
        sock.on('connect', () => {
            sock.setTimeout(0);
            sock.on('data', d => {
                buf += d.toString();
                let idx;
                while ((idx = buf.indexOf(':')) !== -1) {
                    const len = parseInt(buf.slice(0, idx), 10);
                    if (buf.length < idx + 1 + len) break;
                    const body = buf.slice(idx + 1, idx + 1 + len);
                    buf = buf.slice(idx + 1 + len);
                    try {
                        const msg = JSON.parse(body);
                        const p = pending[msg[1]];
                        if (p) { delete pending[msg[1]]; p.resolve(msg); }
                    } catch(e) {}
                }
            });
            sock.on('timeout', () => sock.destroy());
            sock.on('error', () => {});
            sock.on('close', () => {
                Object.keys(pending).forEach(id => { pending[id].reject(new Error('socket closed')); delete pending[id]; });
            });
            resolve(sock);
        });
        sock.on('error', reject);
    });
}

async function waitForMarionette() {
    // Cold starts can take a while — wait generously.
    for (let i = 0; i < 90; i++) {
        try { return await connect(); } catch(e) { await new Promise(r => setTimeout(r, 1000)); }
    }
    throw new Error('cannot connect to marionette on :' + MPORT);
}

// Single-statement scripts ONLY. Multi-statement scripts (or anything
// touching .test.fail textContent) hang marionette's ExecuteScript on a
// cold start — probe-verified 12/12 single-statement queries succeed while
// the multi-statement POLL_SCRIPT timed out every single time.
const Q_TOTAL = 'return document.body.getAttribute("data-test-total")';
const Q_TITLE = 'return document.title';   // finish() writes "N/N passed | FAIL: ..."

// ===== i18n consistency check (dict ↔ template.pot ↔ zh_Hans.po) =====
// Every user-visible msgid must be registered in all three files: the
// runtime zh dict (i18n.js), the translation template and the zh po file.
// A missing registration silently shows English on the desktop — this
// check fails the run instead of deploying untranslated strings.

function readFile(rel) {
    return fs.readFileSync(path.join(THEME_DIR, rel), 'utf8');
}

// Extract `'key': 'value',` pairs from the zh_cn block of i18n.js only
// (the file has other single-quoted strings outside the dict).
function parseDictKeys(src) {
    const start = src.indexOf("'zh_cn': {");
    const end = src.indexOf('};', start);
    const block = src.slice(start, end);
    const keys = new Set();
    const re = /'((?:[^'\\]|\\.)*)':\s*'/g;
    let m;
    while ((m = re.exec(block)) !== null) keys.add(m[1]);
    return keys;
}

function parseMsgids(src) {
    const ids = new Set();
    const re = /^msgid "((?:[^"\\]|\\.)*)"$/gm;
    let m;
    while ((m = re.exec(src)) !== null) {
        // Unescape \" and skip the gettext header entry (msgid "")
        const v = m[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
        if (v) ids.add(v);
    }
    return ids;
}

function i18nConsistencyCheck() {
    const dict = parseDictKeys(readFile('files/htdocs/js/i18n.js'));
    const pot = parseMsgids(readFile('po/template.pot'));
    const po = parseMsgids(readFile('po/zh_Hans/luci-theme-desktop.po'));

    const diff = (a, b) => [...a].filter(k => !b.has(k)).sort();
    const problems = [];
    const report = (bad, what, rel) => {
        if (bad.length) problems.push(what + ':\n  ' + bad.join('\n  ') + '\n  → ' + rel);
    };
    report(diff(dict, pot), 'in i18n.js dict but missing from template.pot', 'po/template.pot');
    report(diff(pot, dict), 'in template.pot but missing from i18n.js dict', 'files/htdocs/js/i18n.js');
    report(diff(po, pot), 'in zh_Hans.po but missing from template.pot', 'po/template.pot');
    report(diff(pot, po), 'in template.pot but missing from zh_Hans.po', 'po/zh_Hans/luci-theme-desktop.po');

    if (problems.length) {
        console.log('❌ i18n consistency failed:\n\n' + problems.join('\n\n'));
        process.exit(1);
    }
    console.log('✅ i18n consistency: dict=' + dict.size + ' pot=' + pot.size + ' po=' + po.size + ' aligned');
}

// ===== Run =====
(async () => {
    let sock = null;
    try {
        i18nConsistencyCheck();
        killFirefox();
        // Spawn about:blank, NOT the test URL directly: when the test page is
        // passed on the command line it starts loading before the marionette
        // session exists; the later Navigate races the in-flight initial
        // load, wedging the navigation state machine so every ExecuteScript
        // afterwards times out. Starting blank and letting the session drive
        // all navigation avoids the race (probe-verified).
        spawn('firefox', ['--headless', '--marionette', '--no-remote', '--new-instance', 'about:blank'],
            { stdio: 'ignore' });
        console.log('firefox started (marionette :' + MPORT + ')');

        sock = await waitForMarionette();
        await sendCmd(sock, 'WebDriver:NewSession', {});
        await new Promise(r => setTimeout(r, 2000));   // let the browser settle
        // Navigate can lose its response on a cold start while the
        // navigation itself completes fine (probe-verified: the execute
        // right after a timed-out Navigate still works). Don't treat it as
        // fatal — the poll loop reads page state directly and picks up
        // results whenever the page is ready.
        try {
            await sendCmd(sock, 'WebDriver:Navigate', { url: URL }, 30000);
        } catch(e) {
            console.log('navigate timeout — continuing to poll (page loads anyway)');
        }
        console.log('page loaded, polling results...');

        async function exec1(script) {
            const res = await sendCmd(sock, 'WebDriver:ExecuteScript', { script }, 8000);
            return res[3].value;
        }

        // All test IIFEs are synchronous — the page finishes within seconds.
        for (let i = 0; i < 30; i++) {
            await new Promise(r => setTimeout(r, 2500));
            let total = null;
            try {
                total = await exec1(Q_TOTAL);
            } catch(e) {
                console.log('  poll tick stuck: ' + e.message);
                continue;
            }
            if (total !== null) {
                // Race: right after navigation the total attribute can be
                // visible while finish() hasn't updated the title yet (it
                // sets title before the attributes). Title is the source of
                // truth — keep polling until it contains " passed".
                let title = '';
                try { title = (await exec1(Q_TITLE)) || ''; } catch(e) { continue; }
                if (title.indexOf(' passed') === -1) continue;
                if (title.indexOf('FAIL:') !== -1) {
                    console.log('❌ Tests: ' + title);
                    // Surface the failing assertions' messages (they live in
                    // the results DOM — the title only carries counts).
                    try {
                        const det = await exec1(
                            "return JSON.stringify(window.__TEST_RESULTS__ ? window.__TEST_RESULTS__.details : [])"
                        );
                        if (det && det !== '[]') console.log('FAIL detail: ' + det);
                    } catch(e) {}
                    process.exit(1);
                }
                console.log('✅ Tests: ' + title);
                process.exit(0);
            }
            if (i > 0 && i % 8 === 0) console.log('  waiting for page... (total=' + total + ')');
        }
        console.log('⚠ Incomplete results — page never finished');
        process.exit(1);
    } catch(e) {
        console.log('⚠ Runner error: ' + e.message);
        process.exit(1);
    } finally {
        if (sock) { try { sock.destroy(); } catch(e) {} }
        try { killFirefox(); } catch(e) {}
    }
})();
