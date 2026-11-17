/* Shared probe library: geckodriver (with retry), luci login, theme assertion.
 * Usage (run from this theme git root):
 *   const lib = require('./lib.js');
 *   await lib.startGecko(); const sid = await lib.newSession();
 *   await lib.login(sid);   await lib.nav(sid, url);
 *   await lib.assertTheme(sid, 'desktop');   // fails loudly on wrong theme
 *   ... await lib.finish(sid);
 * Theme switch via: ./probe/theme-ctl.sh desktop|argon [dev1|dev2]  (this git root)
 *
 * Login cookie name follows the LuCI runtime, not the device: the Lua track
 * (luci-lua-runtime) sets `sysauth`, the ucode track sets `sysauth_http`
 * (authoritative definition: Runtime.cookieName() in
 * files/root/usr/lib/lua/luci/desktop/runtime.lua). The passwordless curl path
 * below therefore reads whichever name the login response actually set instead
 * of hardcoding a track; the ssh-forged-session path (Lua track) injects
 * `sysauth`. */
'use strict';
const { spawn, execSync } = require('child_process');
const http = require('http');

const GPORT = 4444;
// Router addresses come from the environment or probe/.local-env
// (gitignored, template in .local-env.example) — never hardcode devices.
const fs = require('fs');
const path = require('path');
let localEnv = {};
try {
    const envFile = path.join(__dirname, '.local-env');
    if (fs.existsSync(envFile)) {
        fs.readFileSync(envFile, 'utf8').split(/\n/).forEach(function(line) {
            const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
            if (m) localEnv[m[1]] = m[2].replace(/^~/, process.env.HOME || '~');
        });
    }
} catch (e) {}
const ROUTER = process.env.PROBE_ROUTER || localEnv.ROUTER_1 || '127.0.0.1';
// ssh-forged-session target (Lua track box with a root password). Explicit
// PROBE_SSH wins; the key falls back to SSH_KEY_2 from probe/.local-env so
// `PROBE_ROUTER=<253> PROBE_SSH=<253>` is enough on this machine.
const SSH_HOST = process.env.PROBE_SSH || '';
const SSH_KEY = process.env.PROBE_SSH_KEY || localEnv.SSH_KEY_2 || '';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// rgb of --primary (light mode) per theme, for assertion
const THEME_RGB = { argon: '94,114,228', desktop: '40,109,49' };

/* Kill ONLY headless firefox + our own geckodriver. Never use a bare
 * '[f]irefox' pattern — it matches the user's desktop browser (learned). */
function killStale() {
    for (const pat of ['[f]irefox.*--headless', '[g]eckodriver --port']) {
        try { execSync(`pkill -9 -f '${pat}' 2>/dev/null; true`); } catch (e) {}
    }
}

function wd(method, urlPath, body, timeoutMs) {
    return new Promise((resolve, reject) => {
        const data = body ? JSON.stringify(body) : null;
        const req = http.request({ host: '127.0.0.1', port: GPORT, path: urlPath, method,
            headers: { 'Content-Type': 'application/json' } }, res => {
            let b = ''; res.on('data', d => b += d);
            res.on('end', () => resolve({ status: res.statusCode, body: b }));
        });
        req.setTimeout(timeoutMs || 30000, () => req.destroy(new Error('wd timeout')));
        req.on('error', reject);
        if (data) req.write(data);
        req.end();
    });
}

async function exec(sid, script) {
    const r = await wd('POST', `/session/${sid}/execute/sync`, { script, args: [] }, 20000);
    try { return JSON.parse(r.body).value; } catch (e) { return '?(' + r.status + ' ' + String(r.body).slice(0, 300) + ')'; }
}

async function nav(sid, url) { try { await wd('POST', `/session/${sid}/url`, { url }, 25000); } catch (e) {} }

/* geckodriver is flaky to start (port leftovers); retry with full cleanup.
 * Attempts: kill stale -> spawn -> poll /status for up to 10s. */
async function startGecko(attempts = 3) {
    let lastErr;
    for (let a = 0; a < attempts; a++) {
        killStale();
        await sleep(400);
        spawn('geckodriver', ['--port', String(GPORT)], { stdio: 'ignore' });
        for (let i = 0; i < 40; i++) {
            try { await wd('GET', '/status', null, 2000); console.log(`[lib] geckodriver up (attempt ${a + 1})`); return; }
            catch (e) { lastErr = e; await sleep(250); }
        }
        console.log(`[lib] geckodriver attempt ${a + 1} failed, retrying...`);
    }
    throw new Error(`geckodriver failed to start after ${attempts} attempts: ${lastErr && lastErr.message}`);
}

async function newSession() {
    const rs = await wd('POST', '/session', { capabilities: { alwaysMatch: { pageLoadStrategy: 'none', 'moz:firefoxOptions': { args: ['--headless', '--width=1600', '--height=900'] } } } }, 90000);
    if (!rs.body) throw new Error('no session response: ' + JSON.stringify(rs).slice(0, 200));
    const sid = JSON.parse(rs.body).value && JSON.parse(rs.body).value.sessionId;
    if (!sid) throw new Error('session create failed: ' + rs.body.slice(0, 300));
    return sid;
}

/* Passwordless curl login (works on the Lua and ucode tracks alike).
 * Returns { name, value } where `name` is whatever cookie the login response
 * actually set — the runtime is the authority (Lua track `sysauth`, ucode
 * track `sysauth_http`), never the device name or a hardcoded track. The `\t`
 * anchors the name (bare `sysauth` is a prefix of `sysauth_http`); the longer
 * name is listed first so a hypothetical double Set-Cookie resolves to ucode.
 * Shared by login() and non-WebDriver clients (Edge CDP). */
function curlLoginToken(host) {
    const target = host || ROUTER;
    const raw = execSync(`curl -s -c - -o /dev/null -d "luci_username=root&luci_password=" http://${target}/cgi-bin/luci/`, { encoding: 'utf8' });
    const cm = raw.match(/(sysauth_http|sysauth)\t(\S+)/);
    if (!cm) throw new Error('login failed: no sysauth cookie obtained');
    return { name: cm[1], value: cm[2] };
}

/* Which of the two known cookie names actually authenticates this session on
 * `host`? The runtime decides (Lua `sysauth`, ucode `sysauth_http`) — ask the
 * box itself instead of inferring a track from the device name. The login form
 * (`luci_username`) is the tell: an authenticated response never contains it. */
function detectCookieName(host, tok) {
    for (const name of ['sysauth', 'sysauth_http']) {
        const html = execSync(`curl -s -H "Cookie: ${name}=${tok}" http://${host}/cgi-bin/luci/`, { encoding: 'utf8' });
        if (!/luci_username/.test(html)) return name;
    }
    return 'sysauth';
}

async function login(sid) {
    if (SSH_HOST) {
        // PROBE_SSH is set so root-side helpers (staging probes etc.) can
        // reach the box — it must NOT downgrade the login: prefer a REAL
        // login when the box accepts one (empty-password curl). Real login
        // sessions are the ONLY ones rpcd grants uci writes to (q676: forged
        // sessions are ACL-denied on both tracks even with acl:"unlimited"
        // stored). Passwordless boxes (dev1) log in here; password boxes
        // (dev2: endpoint no_password=false, empty POST re-renders the login
        // form — q676) fall through to the forge below. q652b note: that run
        // executed against dev1 (sysauth_http cookie), NOT 253 — 253 has
        // never accepted an empty-password login.
        const host = SSH_HOST;
        try {
            const auth = curlLoginToken(host);
            console.log(`[lib] login cookie: ${auth.name} (from login response)`);
            await nav(sid, `http://${host}/cgi-bin/luci/`);
            await sleep(1500);
            await wd('POST', `/session/${sid}/cookie`, { cookie: { name: auth.name, value: auth.value, path: '/', httpOnly: true } });
            await nav(sid, `http://${host}/cgi-bin/luci/`);
            await sleep(2500);
            return auth;
        } catch (e) {
            console.log('[lib] curl login unavailable (' + String(e.message).split('\n')[0].slice(0, 70) + ') — ssh forge fallback');
        }
        // Forge a ubus session over ssh (the router's own ubus daemon) and
        // inject it as the session cookie. PROBE_SSH=<host>
        // PROBE_SSH_KEY=<keyfile> (key defaults to SSH_KEY_2 from
        // probe/.local-env). acl "unlimited" is stored (session get shows
        // it) but does NOT grant uci writes on either track (q676: dev1
        // forge control denied too) — forge sessions are for browsing and
        // read flows; uci staging on password boxes goes through the
        // root-side CLI route in compat-hot.js (route 'cli').
        const key = SSH_KEY ? `-i ${SSH_KEY}` : '';
        const create = execSync(`ssh ${key} root@${host} "ubus call session create '{\\"timeout\\":900}'"`, { encoding: 'utf8' });
        const tok = JSON.parse(create).ubus_rpc_session;
        execSync(`ssh ${key} root@${host} "ubus call session set '{\\"ubus_rpc_session\\":\\"${tok}\\",\\"values\\":{\\"token\\":\\"${tok}\\",\\"username\\":\\"root\\",\\"acl\\":\\"unlimited\\"}}'"`);
        // Cookie name comes from the box (runtime-driven), not from a
        // device→track assumption — two devices have both drifted tracks.
        const cookieName = detectCookieName(host, tok);
        // NOTE: navigate to the PROBE_SSH host itself — lib.ROUTER may
        // point at a DIFFERENT device (ROUTER_1), which would register the
        // cookie on the wrong domain and leave the probe logged out
        // (2026-08-29: the 253 probe showed the login page because the
        // cookie was injected on mobile's domain).
        await nav(sid, `http://${host}/cgi-bin/luci/`);
        await sleep(1500);
        console.log(`[lib] login cookie: ${cookieName} (ssh-forged session, from the runtime)`);
        await wd('POST', `/session/${sid}/cookie`, { cookie: { name: cookieName, value: tok, path: '/', httpOnly: true } });
        // Re-navigate WITH the cookie: the first nav rendered the
        // unauthenticated bootstrap page; the shell only renders after a
        // request that carries the session cookie.
        await nav(sid, `http://${host}/cgi-bin/luci/`);
        await sleep(2500);
        return { name: cookieName, value: tok };
    }
    const auth = curlLoginToken();
    console.log(`[lib] login cookie: ${auth.name} (from login response)`);
    await nav(sid, `http://${ROUTER}/cgi-bin/luci/`);
    await sleep(1500);
    await wd('POST', `/session/${sid}/cookie`, { cookie: { name: auth.name, value: auth.value, path: '/', httpOnly: true } });
    await nav(sid, `http://${ROUTER}/cgi-bin/luci/`);
    await sleep(2500);
    // Return the session token too: probes that need the rpcd session id
    // (e.g. ssh `ubus call uci revert`) can use it without re-parsing curl.
    return auth;
}

/* Normalize #rrggbb or rgb(r,g,b) to 'r,g,b'. */
function norm(v) {
    const s = String(v).trim();
    const hex = s.match(/^#?([0-9a-f]{6})$/i);
    if (hex) {
        const n = parseInt(hex[1], 16);
        return [n >> 16 & 255, n >> 8 & 255, n & 255].join(',');
    }
    return s.replace(/[^\d,]/g, '');
}

/* Read the --primary variable and map it to a theme name. */
async function theme(sid) {
    const v = await exec(sid, `return (function(){var cs=getComputedStyle(document.documentElement);return (cs.getPropertyValue('--primary')||'').trim();})()`);
    const rgb = norm(v);
    for (const t in THEME_RGB) if (rgb === THEME_RGB[t]) return t;
    return 'unknown:' + v;
}

/* Fail loudly if the page is not rendered with the expected theme. */
async function assertTheme(sid, want) {
    const got = await theme(sid);
    if (got !== want) throw new Error(`theme mismatch: want ${want}, got ${got} — run ./theme-ctl.sh ${want} first?`);
}

async function finish(sid) {
    await wd('DELETE', '/session/' + sid, null, 5000).catch(() => {});
    killStale();
}

module.exports = { sleep, exec, nav, wd, startGecko, newSession, login, curlLoginToken, detectCookieName, theme, assertTheme, finish, ROUTER, SSH_HOST, SSH_KEY };
