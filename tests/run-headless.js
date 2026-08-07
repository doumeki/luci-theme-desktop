#!/usr/bin/env node
/* Desktop Theme — Headless Test Runner (Marionette)
 *
 * Drives firefox --marionette directly (the reliable way on snap firefox:
 * --no-remote --new-instance avoid the single-instance/profile locks that
 * make --screenshot mode hang). The page is loaded from file:// — no HTTP
 * server needed. Results are read straight from the DOM.
 */
const { spawn, execSync } = require('child_process');
const net = require('net');
const path = require('path');

// Hard-kill any stale firefox so the fresh instance can claim :2828.
// (SIGTERM lets a dying firefox hold the port — new instance then
// binds nowhere and connect() hits the zombie → "socket closed".)
// Wait until the process is really gone (pkill -0 finds nothing).
function killFirefox() {
    try { execSync('pkill -9 -x firefox 2>/dev/null; true'); } catch(e) {}
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
        try { execSync('pkill -0 -x firefox 2>/dev/null'); } catch(e) { return; }
        execSync('sleep 0.2');
    }
}

const THEME_DIR = path.resolve(__dirname, '..');
const URL = 'file://' + path.join(THEME_DIR, 'tests/js/test-runner.html');
const MPORT = 2828;
const POLL_MS = 2500;
const TIMEOUT_MS = 90000;

// ===== 1. Start firefox with Marionette =====
killFirefox();
const ff = spawn('firefox', ['--headless', '--marionette', '--no-remote', '--new-instance', URL],
    { stdio: 'ignore' });
console.log('firefox started (marionette :' + MPORT + ')');

// ===== 2. Marionette client =====
let nextId = 1;
const pending = {};

function sendCmd(sock, method, params) {
    const id = nextId++;
    const msg = JSON.stringify([0, id, method, params || {}]);
    sock.write(msg.length + ':' + msg);
    return new Promise((resolve, reject) => {
        pending[id] = { resolve, reject };
        setTimeout(() => { if (pending[id]) { delete pending[id]; reject(new Error('cmd timeout: ' + method)); } }, 40000);
    });
}

function connect() {
    return new Promise((resolve, reject) => {
        const sock = net.createConnection({ port: MPORT, host: '127.0.0.1' });
        let buf = '';
        sock.on('connect', () => {
            // No idle timeout: the poll loop intentionally waits long
            // stretches with no traffic while the page runs its tests.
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
    for (let i = 0; i < 20; i++) {
        try { return await connect(); } catch(e) { await new Promise(r => setTimeout(r, 1000)); }
    }
    throw new Error('cannot connect to marionette on :' + MPORT);
}

// ===== 3. Run =====
(async () => {
    try {
        const sock = await waitForMarionette();
        await sendCmd(sock, 'WebDriver:NewSession', {});
        await new Promise(r => setTimeout(r, 2000));   // let the browser settle
        await sendCmd(sock, 'WebDriver:Navigate', { url: URL });
        console.log('page loaded, polling results...');

        // Wait for the page to finish (all test IIFEs are synchronous —
        // once the pass/fail counts stop changing, the run is done).
        // The page's main thread can stay busy with background timers,
        // so query ONCE after a generous settle time instead of polling.
        await new Promise(r => setTimeout(r, 35000));
        const res = await sendCmd(sock, 'WebDriver:ExecuteScript', {
            script: "var pass=document.querySelectorAll('.test.pass').length;" +
                    "var fail=document.querySelectorAll('.test.fail').length;" +
                    "var fails=Array.from(document.querySelectorAll('.test.fail')).slice(0,10).map(function(f){return f.textContent.substring(0,110)});" +
                    "return JSON.stringify({pass:pass,fail:fail,total:pass+fail,fails:fails})"
        });
        const v = JSON.parse(res[3].value);
        if (v.fail > 0) {
            console.log('❌ Tests: ' + v.total + ' — ' + v.pass + ' passed, ' + v.fail + ' failed');
            (v.fails || []).forEach(f => console.log('  • ' + f));
            sock.destroy();
            process.exit(1);
        }
        if (v.total >= 290) {
            console.log('✅ Tests: ' + v.total + '/' + v.total + ' all passed');
            sock.destroy();
            process.exit(0);
        }
        console.log('⚠ Incomplete results (total=' + v.total + '), page may still be running');
        sock.destroy();
        process.exit(1);
    } catch(e) {
        console.log('⚠ Runner error: ' + e.message);
        process.exit(1);
    } finally {
        killFirefox();
    }
})();
