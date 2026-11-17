/* compat-hot.js — L4 hot pack: the ~10 deep interaction flows that generic
 * wide-scan detectors cannot assert. Built from the case drivers:
 *   H2/H2b/H9  <- q602-repro.js (poll shape, wan4 fill, hidden copy, narrow)
 *   H3         <- q652b.js C1  (changes full flow in the real WM window)
 *   H4         <- q656.js  E   (session expiry UX: text + lock + shell toast)
 *   H5         <- q656.js  D   (stock banner Dismiss fades)
 * Expectations adapt to the firmware/era: e.g. H2b hidden-copy fill depends on
 * desktop.settings.tab_era (legacy -> filled; unset -> stubbed by design),
 * and stock features a firmware lacks are recorded as skip-reason, not fail.
 *
 * Usage: node probe/compat-hot.js --label vm2512
 *        PROBE_ROUTER=<ip> PROBE_SSH=<ip> node probe/compat-hot.js --label dev1
 * Output: /tmp/compat-hot/<label>/report.json + shots/ + log.txt (masked).
 */
'use strict';
const fs = require('fs');
const { execFileSync } = require('child_process');
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, finish } = lib;

const BASE = () => 'http://' + lib.ROUTER;
const SSH_HOST = process.env.PROBE_SSH || lib.SSH_HOST || lib.ROUTER;
/* PROBE_SSH_KEY_FORCE wins even when empty — lets an empty-password box run
 * without -i (lib falls back to SSH_KEY_2 otherwise, wrong for dev1). */
const SSH_KEY = ('PROBE_SSH_KEY_FORCE' in process.env) ? process.env.PROBE_SSH_KEY_FORCE : lib.SSH_KEY;
let LOG = '';
function mask(s) {
    return String(s)
        .replace(/github_pat_\S+/g, '<masked>')
        .replace(/\b[0-9a-f]{40}\b/g, '<masked-token>')
        .replace(/([0-9]{1,3}\.){3}[0-9]{1,3}/g, '<masked-ip>');
}
function say(s) { const line = mask(s); LOG += line + '\n'; console.log(line); }
function ssh(cmdStr) {
    const full = (SSH_KEY ? ['-i', SSH_KEY] : []).concat(
        ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', 'root@' + SSH_HOST, cmdStr]);
    try { return execFileSync('ssh', full, { encoding: 'utf8', timeout: 20000 }).trim(); }
    catch (e) { return 'SSH-ERR: ' + String(e.message).split('\n')[0]; }
}
const shl = (c) => ssh(c + ' 2>/dev/null || echo __EMPTY__');

async function shot(sid, name) {
    try {
        const r = await lib.wd('GET', '/session/' + sid + '/screenshot', null, 20000);
        let b64 = null; try { b64 = JSON.parse(r.body).value; } catch (e) {}
        if (typeof b64 === 'string' && b64.length > 1000) {
            fs.writeFileSync(OUT + '/shots/' + name + '.png', Buffer.from(b64, 'base64'));
            return true;
        }
    } catch (e) {}
    return false;
}

/* ---- session helpers (browser-session-scoped delta via ubus_rpc_session) ---- */
let TOK = ''; let tokDead = false; /* set after H4 destroys the session */
function stageChange() {
    const j = '{"ubus_rpc_session":"' + TOK + '","config":"attendedsysupgrade","type":"client","name":"client","values":{"login_check_for_upgrades":"1"}}';
    return ssh("ubus call uci set '" + j + "'");
}
function revertDelta() {
    const j = '{"ubus_rpc_session":"' + TOK + '","config":"attendedsysupgrade"}';
    return ssh("ubus call uci revert '" + j + "'");
}
function deltaView() {
    const j = '{"ubus_rpc_session":"' + TOK + '"}';
    return ssh("ubus call uci changes '" + j + "'");
}
function killSession() {
    const j = '{"ubus_rpc_session":"' + TOK + '"}';
    try { return ssh("ubus call session destroy '" + j + "'"); }
    catch (e) { return 'destroy-failed'; }
}

/* ---- page-side scripts (brace-balanced, proven in q602/q652b/q656) ---- */
const JS_INSTALL = "return (function(){if(window.__scanInstalled){return 'already('+document.readyState+')';}window.__scanInstalled=true;window.__scanErr=[];window.__scanReq=[];window.addEventListener('error',function(e){window.__scanErr.push(String((e&&e.message)||(e&&e.type)||'error').slice(0,140));});window.addEventListener('unhandledrejection',function(e){window.__scanErr.push('promise: '+String((e&&e.reason)||'').slice(0,140));});var xo=XMLHttpRequest.prototype.open;var xs=XMLHttpRequest.prototype.send;XMLHttpRequest.prototype.open=function(m,u){this.__m=m;this.__u=u;return xo.apply(this,arguments);};XMLHttpRequest.prototype.send=function(){var x=this;var t0=Date.now();x.addEventListener('load',function(){try{window.__scanReq.push({m:x.__m,u:String(x.__u||'').slice(0,140),s:x.status,ms:Date.now()-t0});}catch(e){}});x.addEventListener('error',function(){window.__scanReq.push({m:x.__m,u:String(x.__u||''),s:0,ms:Date.now()-t0});});return xs.apply(this,arguments);};return 'installed('+document.readyState+')';})()";
const JS_WAN = "return (function(){var d=document,w=window,r={};var wi=d.getElementById('wan4_i'),ws=d.getElementById('wan4_s'),w6=d.getElementById('wan6_i');r.wan4_i=wi?String(wi.innerHTML).slice(0,60):'ABSENT';r.wan4_s=ws?String(ws.innerHTML).slice(0,60):'ABSENT';r.wan6_i=w6?String(w6.innerHTML).slice(0,40):'ABSENT';r.xhr=w.XHR?('poll='+String(w.XHR.poll).slice(0,40)+' _q='+(w.XHR._q?w.XHR._q.length:'none')+' _i='+(w.XHR._i?'active':'none')):'ABSENT';var req=window.__scanReq||[];var cnt={};for(var k=0;k<req.length;k++){var key=String(req[k].u).replace(/[?#].*$/,'');cnt[key]=(cnt[key]||0)+1;}var poll=false;for(var u in cnt){if(cnt[u]>=2){poll=true;break;}}r.pollAlive=poll;r.reqN=req.length;var main=d.querySelector('#maincontent,.container,main');r.mainText=main?String(main.textContent||'').replace(/\\s+/g,' ').trim().length:-1;var errs=window.__scanErr||[];r.jsErr=errs.length;r.errHead=errs.slice(0,3).join(' | ');return r;})()";
const JS_BANNER = "return (function(){var ms=document.querySelectorAll('.alert-message');for(var i=0;i<ms.length;i++){if(/New Firmware Available/i.test(ms[i].textContent))return {found:true};}return {found:false};})()";
const JS_BANNER_GONE = "return (function(){var ms=document.querySelectorAll('.alert-message');for(var i=0;i<ms.length;i++){if(/New Firmware Available/i.test(ms[i].textContent))return false;}return true;})()";
const JS_CLICK_DISMISS = "return (function(){var ms=document.querySelectorAll('.alert-message');for(var i=0;i<ms.length;i++){if(/New Firmware Available/i.test(ms[i].textContent)){var bs=ms[i].querySelectorAll('button');for(var j=0;j<bs.length;j++){if(/Dismiss/i.test(bs[j].textContent)){bs[j].click();return 'dismiss-clicked';}}}}return 'no-banner-or-button';})()";
const JS_IREVERT = "return (function(){var b=document.getElementById('revert');if(!b)return 'NO-REVERT-BTN';b.click();return 'clicked';})()";
const JS_ISTATUS = "return String((document.getElementById('status')||{}).textContent||'')";
const JS_UGPROBE = "return (function(){var x=new XMLHttpRequest();x.open('GET','/cgi-bin/luci/admin/desktop/uci_changes',false);x.send();return {status:x.status,head:String(x.responseText||'').replace(/\\s+/g,' ').slice(0,120)};})()";
const JS_ARB = "return (function(){var x=new XMLHttpRequest();x.open('GET','/cgi-bin/luci/admin/status/overview?embed=1&_q='+Math.random(),false);x.send();return {status:x.status,loginPage:String(x.responseText||'').indexOf('luci_username')>=0};})()";
const JS_FRAMES = (p) => "return (function(){var fs=document.querySelectorAll('iframe');var out=null;for(var i=0;i<fs.length;i++){var s=String(fs[i].src||'');if(s.indexOf('/" + p + "')!==-1){out={idx:i,src:s.replace(/^https?:\\/\\/[^/]+/,'')};break;}}return out;})()";
const JS_FRAMES_ALL = "return (function(){var fs=document.querySelectorAll('iframe');var out=[];for(var i=0;i<fs.length;i++){out.push({idx:i,src:String(fs[i].src||'').replace(/^https?:\\/\\/[^/]+/,'').slice(0,140)});}return out;})()";
const JS_WM_OPEN = (p) => "return (function(){try{WM.open('/cgi-bin/luci/" + p + "','hot');return 'wm-open-ok';}catch(e){return 'wm-open-fail:'+String(e&&e.message||e);}})()";
const JS_TOAST = "return (function(){var t=document.querySelector('.desktop-toast[data-key=\"auth-expired\"]');return t?{present:true,text:String(t.textContent).replace(/\\s+/g,' ').slice(0,100)}:{present:false};})()";
const JS_BTN_LOCKED = "return (function(){var a=document.getElementById('apply'),b=document.getElementById('revert');return {apply:a?!!a.disabled:'absent',revert:b?!!b.disabled:'absent'};})()";
const JS_LOGINCHECK = "return !!document.querySelector('input[name=\"luci_username\"]')";

async function top(sid) { const r = await lib.wd('POST', '/session/' + sid + '/frame', { id: null }, 10000); return r.status; }
async function findFrame(sid, p) { return exec(sid, JS_FRAMES(p)); }

/* check result helper — normalizes 'fail: reason' into status=fail so the
 * summary counts every failure (q668: H2b/H6/H7 fell out of the counters). */
const R = []; let OUT = '/tmp/compat-hot/run';
function rec(id, status, detail) {
    let st = String(status || ''); let det = String(detail || '');
    if (st.indexOf('fail') === 0 && st !== 'fail') { det = st.slice(5).trim() + (det ? ' | ' + det : ''); st = 'fail'; }
    const r = { id, status: st, detail: det.slice(0, 300) };
    R.push(r); say('[hot] ' + id + ' -> ' + st + (det ? ' : ' + det : '')); return r;
}

(async function main() {
    const argv = process.argv.slice(2);
    function argOf(name, dflt) { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; }
    const label = String(argOf('--label', 'run')).replace(/([0-9]{1,3}\.){3}[0-9]{1,3}/g, 'host').replace(/[^A-Za-z0-9_-]/g, '') || 'run';
    OUT = '/tmp/compat-hot/' + label;
    fs.mkdirSync(OUT + '/shots', { recursive: true });
    const t0 = Date.now();
    say('== compat-hot L4 @ label=' + label + ' ==');

    let sid = null; let era = '';
    try {
        await startGecko();
        sid = await newSession();
        const auth = await login(sid);
        TOK = (auth && auth.value) || '';
        say('[lib] login cookie=' + (auth && auth.name) + ' tok=' + (TOK ? TOK.slice(0, 6) + '…' : 'NONE'));
        era = shl('uci -q get desktop.settings.tab_era');
        say('[lib] tab_era=' + (era === '__EMPTY__' ? '(unset=modern)' : era));

        /* H1: login -> shell boot -> theme assertion */
        await nav(sid, BASE() + '/cgi-bin/luci/admin/status/overview');
        await sleep(4000);
        let h1 = 'pass';
        try { await lib.assertTheme(sid, 'desktop'); } catch (e) { h1 = 'fail: ' + e.message; }
        rec('H1-login-shell-theme', h1);

        /* H2: overview embed — poll alive + interface block fills (adaptive) */
        await nav(sid, BASE() + '/cgi-bin/luci/admin/status/overview?embed=1');
        await sleep(3000);
        await exec(sid, JS_INSTALL);
        await sleep(12000);
        const w = await exec(sid, JS_WAN);
        let h2 = 'pass'; const h2why = [];
        if (!w) { h2 = 'fail'; h2why.push('no probe result'); }
        else {
            if (!w.pollAlive) { h2 = 'fail'; h2why.push('poll-dead'); }
            if (w.jsErr > 0) { h2 = 'fail'; h2why.push('jserr=' + w.errHead); }
            if (w.mainText < 50) { h2 = 'fail'; h2why.push('mainBlank=' + w.mainText); }
            /* old ids are stock-page-shape dependent: 19.07 has wan4_i/_s/wan6_i,
             * 25.12+ dropped them (redesigned overview) — record, never fail */
            if (w.wan4_s === 'ABSENT') h2why.push('old ids absent (modern page shape)');
            else h2why.push('wan4_s=' + String(w.wan4_s).slice(0, 30));
        }
        rec('H2-overview-embed-poll-fill', h2, (w ? 'reqN=' + w.reqN + ' mainText=' + w.mainText + ' | ' + h2why.join(' ') : ''));
        await shot(sid, 'H2-overview-embed');

        /* H2b: top-level face — hidden copy fill depends on tab_era */
        await nav(sid, BASE() + '/cgi-bin/luci/admin/status/overview');
        await sleep(9000);
        const wt = await exec(sid, JS_WAN);
        let h2b; const h2bwhy = [];
        if (era === 'legacy') {
            h2b = (wt && wt.wan4_s && wt.wan4_s !== 'ABSENT' && !/获取中/.test(wt.wan4_s) && wt.wan4_s.length > 1) ? 'pass' : 'fail';
            if (h2b === 'fail') h2bwhy.push('legacy expects hidden copy filled, got ' + (wt && wt.wan4_s));
        } else {
            /* modern: stock markup drops the old ids; the user face is the app
             * iframe and the top-level copy is display:none. Assert a clean boot;
             * record poll shape + background reqN (the theme stub targets
             * XHR.poll only — modern LuCI.prototype.poll is a separate mechanism,
             * hidden-copy polling there is an open question for review). */
            h2b = wt && wt.jsErr === 0 ? 'pass' : 'fail';
            if (h2b === 'fail') h2bwhy.push('jserr=' + (wt && wt.errHead));
            if (wt && wt.reqN > 0) h2bwhy.push('NOTE top-face reqN=' + wt.reqN + ' (hidden copy may still poll on modern)');
            if (wt && wt.wan4_s !== 'ABSENT') h2bwhy.push('old ids present: wan4_s=' + String(wt.wan4_s).slice(0, 24));
        }
        rec('H2b-top-face-hidden-copy-era-adaptive', h2b, 'era=' + (era === '__EMPTY__' ? 'unset' : era) + ' xhr=' + String(wt && wt.xhr).slice(0, 60) + ' reqN=' + (wt && wt.reqN) + ' ' + h2bwhy.join(' '));

        /* H3: changes full flow in the real WM window (valid session) */
        stageChange();
        await sleep(800);
        const wmo3 = await exec(sid, JS_WM_OPEN('admin/desktop/changes'));
        await sleep(2500);
        const fr3 = await findFrame(sid, 'admin/desktop/changes');
        if (!fr3) rec('H3-changes-full-flow', 'fail: changes frame not found', 'wm=' + wmo3);
        else {
            await lib.wd('POST', '/session/' + sid + '/frame', { id: fr3.idx }, 10000);
            await sleep(800);
            const probe = await exec(sid, JS_UGPROBE);
            say('[hot] H3 in-frame uci_changes: ' + JSON.stringify(probe));
            await exec(sid, JS_IREVERT);
            await sleep(350);
            const st350 = await exec(sid, JS_ISTATUS);
            await sleep(500);
            const st850 = await exec(sid, JS_ISTATUS);
            await top(sid);
            const delta = deltaView();
            const ok = /Reverted/.test(String(st350) + String(st850)) && delta.indexOf('login_check_for_upgrades') === -1;
            rec('H3-changes-full-flow', ok ? 'pass' : 'fail', 'status@350=' + JSON.stringify(st350) + ' @850=' + JSON.stringify(st850) + ' delta=' + delta.replace(/\s+/g, ' ').slice(0, 80));
            await shot(sid, 'H3-after-revert');
        }
        await nav(sid, BASE() + '/cgi-bin/luci/admin/status/overview');
        await sleep(3000);

        /* H5: stock banner Dismiss (skip when firmware has no banner) */
        stageChange();
        await sleep(800);
        await nav(sid, BASE() + '/cgi-bin/luci/admin/status/overview?embed=1');
        let banner = null;
        for (let i = 0; i < 17; i++) { const b = await exec(sid, JS_BANNER); if (b && b.found) { banner = b; break; } await sleep(1500); }
        if (!banner) rec('H5-stock-banner-dismiss', 'skip', 'no "New Firmware Available" banner within 25s (firmware without upgrade check or pref committed)');
        else {
            await exec(sid, JS_CLICK_DISMISS);
            await sleep(1300);
            const gone = await exec(sid, JS_BANNER_GONE);
            rec('H5-stock-banner-dismiss', gone === true ? 'pass' : 'fail', 'gone=' + JSON.stringify(gone));
            await shot(sid, 'H5-dismissed');
        }

        /* H6: password page in WM window (classic CBI representative).
         * WM.open must run on a shell (top-level) page — after H5 we are still
         * on the embed page where wm.js is not loaded (q668: WM undefined).
         * Firmware without a separate password page (dev2-era: combined under
         * /admin/system/admin) falls back to that page with a note. */
        await nav(sid, BASE() + '/cgi-bin/luci/admin/status/overview');
        await sleep(4000);
        let wmo6 = await exec(sid, JS_WM_OPEN('admin/system/admin/password'));
        await sleep(3500);
        let fr6 = await findFrame(sid, 'admin/system/admin/password');
        let h6page = 'admin/system/admin/password';
        if (!fr6) {
            say('[hot] H6 no separate password page — falling back to /admin/system/admin');
            h6page = 'admin/system/admin';
            await nav(sid, BASE() + '/cgi-bin/luci/admin/status/overview');
            await sleep(4000);
            await exec(sid, JS_WM_OPEN(h6page));
            await sleep(3500);
            const all6 = await exec(sid, JS_FRAMES_ALL);
            const arr6 = Array.isArray(all6) ? all6 : [];
            fr6 = arr6.filter(f => String(f.src).indexOf('/admin/system/admin') !== -1 && String(f.src).indexOf('password') === -1)[0] || null;
        }
        if (!fr6) rec('H6-password-window', 'fail: frame not found', 'wm=' + wmo6);
        else {
            await lib.wd('POST', '/session/' + sid + '/frame', { id: fr6.idx }, 10000);
            await sleep(1500);
            const d6 = await exec(sid, JS_WAN);
            await top(sid);
            rec('H6-password-window', d6 && d6.jsErr === 0 ? 'pass' : 'fail', 'page=' + h6page + ' jsErr=' + (d6 && d6.jsErr) + ' errHead=' + (d6 && d6.errHead));
            await shot(sid, 'H6-password');
        }

        /* H7: network page in WM window (misalignment hotspot; read-only) */
        const wmo7 = await exec(sid, JS_WM_OPEN('admin/network/network'));
        await sleep(4000);
        const fr7 = await findFrame(sid, 'admin/network/network');
        if (!fr7) rec('H7-network-window', 'fail: frame not found', 'wm=' + wmo7);
        else {
            await lib.wd('POST', '/session/' + sid + '/frame', { id: fr7.idx }, 10000);
            await sleep(2000);
            const d7 = await exec(sid, JS_WAN);
            await top(sid);
            rec('H7-network-window', d7 && d7.jsErr === 0 ? 'pass' : 'fail', 'jsErr=' + (d7 && d7.jsErr) + ' errHead=' + (d7 && d7.errHead));
            await shot(sid, 'H7-network');
        }

        /* H8: wallpaper API (read-only list) */
        const wp = await exec(sid, JS_PAGE_GET('/cgi-bin/luci/admin/desktop/list_wallpapers'));
        const wpok = wp && /\{"ok":true|"list":|\[/.test(String(wp).slice(0, 200));
        rec('H8-wallpaper-list-api', wpok ? 'pass' : 'fail', String(wp).slice(0, 160));

        /* H9: narrow window 600x800 (q602 C) */
        await lib.wd('POST', '/session/' + sid + '/window/rect', { width: 600, height: 800 }, 10000);
        await nav(sid, BASE() + '/cgi-bin/luci/admin/status/overview');
        await sleep(9000);
        const wn = await exec(sid, JS_WAN);
        rec('H9-narrow-600px', wn && wn.jsErr === 0 ? 'pass' : 'fail', 'iframe fill=' + (wn && wn.wan4_s) + ' jsErr=' + (wn && wn.jsErr));
        await shot(sid, 'H9-narrow');
        await lib.wd('POST', '/session/' + sid + '/window/rect', { width: 1600, height: 900 }, 10000);

        /* H4: session expiry UX (kills TOK — near the end by design) */
        stageChange();
        await sleep(800);
        const wmo4 = await exec(sid, JS_WM_OPEN('admin/desktop/changes'));
        await sleep(2500);
        killSession(); tokDead = true;
        const arb = await exec(sid, JS_ARB);
        if (!(arb && arb.loginPage === true)) rec('H4-session-expiry-ux', 'skip', 'session could not be invalidated (arb=' + JSON.stringify(arb) + ')');
        else {
            const fr4 = await findFrame(sid, 'admin/desktop/changes');
            if (!fr4) rec('H4-session-expiry-ux', 'fail: changes frame not found');
            else {
                await lib.wd('POST', '/session/' + sid + '/frame', { id: fr4.idx }, 10000);
                await sleep(600);
                await exec(sid, JS_IREVERT);
                await sleep(600);
                const st4 = await exec(sid, JS_ISTATUS);
                const lock4 = await exec(sid, JS_BTN_LOCKED);
                await top(sid);
                await sleep(900);
                const toast = await exec(sid, JS_TOAST);
                const msgOk = /Session expired/.test(String(st4));
                const toastOk = toast && toast.present === true;
                rec('H4-session-expiry-ux', msgOk && toastOk ? 'pass' : 'fail',
                    'status=' + JSON.stringify(st4) + ' lock=' + JSON.stringify(lock4) + ' toast=' + JSON.stringify(toast));
                await shot(sid, 'H4-expired');
            }
        }

        /* H10: logout -> login page reappears */
        await nav(sid, BASE() + '/cgi-bin/luci/admin/logout');
        await sleep(3500);
        const li = await exec(sid, JS_LOGINCHECK);
        rec('H10-logout-loginpage', li === true ? 'pass' : 'fail', 'loginInput=' + JSON.stringify(li));
        await shot(sid, 'H10-login');
    } catch (e) {
        say('FATAL: ' + (e && e.stack || e));
    }
    /* cleanup: best-effort (TOK may already be destroyed — delta dies with it) */
    try {
        if (tokDead) say('[ssh] session destroyed in H4 — pending changes die with the session (revert skipped, expected)');
        else say('[ssh] cleanup revert: ' + revertDelta().slice(0, 40));
        say('[ssh] final delta: ' + deltaView().replace(/\s+/g, ' ').slice(0, 100));
    } catch (e) {}
    try { if (sid) await finish(sid); } catch (e) {}
    const pass = R.filter(r => r.status === 'pass').length;
    const fail = R.filter(r => r.status === 'fail').length;
    const skip = R.filter(r => r.status === 'skip').length;
    const report = {
        label: label, started: new Date(t0).toISOString(), durationMs: Date.now() - t0,
        era: era === '__EMPTY__' ? 'unset(modern)' : era,
        summary: { total: R.length, pass, fail, skip }, checks: R
    };
    fs.writeFileSync(OUT + '/report.json', JSON.stringify(report, null, 1));
    say('[summary] ' + pass + ' pass / ' + fail + ' fail / ' + skip + ' skip -> ' + OUT + '/report.json');
    fs.writeFileSync(OUT + '/log.txt', mask(LOG));
    console.log('Q-HOT DONE');
})();

const JS_PAGE_GET = (u) => "return (function(){try{var x=new XMLHttpRequest();x.open('GET'," + JSON.stringify(u) + ",false);x.send();return x.status+'\\n'+x.responseText;}catch(e){return '0\\nXHR-ERR '+e.message;}})()";
