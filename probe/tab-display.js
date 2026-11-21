/* tab-display.js — R6: is the TAB BAR actually DISPLAYED correctly?
 *
 * Curl cannot see this: wm.js builds a MIRROR strip in the window titlebar
 * from the iframe's ul.tabs, hides the page's own bar, and switches the window
 * identity (static title -> address bar) via the `has-tabs` class. A 200 page
 * can still display no tabs — the state users report as "tab 显示不对".
 *
 * Assertions per entry point (start menu / direct URL / no-tab control):
 *   1. strip item count == menu-declared tab count, strip visible,
 *      static .window-title hidden;
 *   2. mirror labels/order == iframe ul.tabs labels/order;
 *   3. mirror marks the tab matching the iframe URL as active (tb-active);
 *   4. clicking a mirror tab navigates, keeps the strip, moves active;
 *   5. a no-tab page must NOT show a strip (title visible).
 *
 * Notes learned on iStoreOS 25.12.6 (q944-q946):
 *   - `/?app=` deep links are dropped by the quickstart root redirect -> use a
 *     direct page URL (the theme opens it as a window via _openBootApp);
 *   - has-tabs flips for ~one scan tick during iframe navigation, so sample
 *     after a settle poll instead of a fixed sleep.
 *
 * Usage:
 *   PROBE_ROUTER=192.0.2.1 node probe/tab-display.js --app admin/services/oaf
 * Exit: 0 pass, 1 display violation, 2 probe error.
 */
'use strict';

const fs = require('fs');
const lib = require('./lib.js');

const args = process.argv.slice(2);
function arg(n, d) { const i = args.indexOf('--' + n); return i === -1 ? d : (args[i + 1] || ''); }
const APP = arg('app', 'admin/services/oaf').replace(/^\/+/, '');
const JSON_OUT = arg('json', '');
const SHOTS = arg('shots', '');
const HOST = lib.ROUTER || process.env.PROBE_ROUTER;

if (!HOST) { console.log('[td] no PROBE_ROUTER'); process.exit(2); }

const JS_MENU_COUNT = `return (function(){
  var req=new XMLHttpRequest(); req.open('GET','/cgi-bin/luci/admin/menu',false); req.send();
  if(req.status!==200) return -1;
  var t=JSON.parse(req.responseText||'{}'); var segs=${JSON.stringify(APP)}.split('/'); var n=t;
  for(var i=0;i<segs.length;i++){ if(!n.children||!n.children[segs[i]]) return -2; n=n.children[segs[i]]; }
  var c=0; for(var k in (n.children||{})){ var ch=n.children[k]; if(ch.satisfied!==false && ch.title && ch.title!=='') c++; }
  return c;
})()`;

const JS_STATE = `return (function(){
  var out={count:0, hasTabs:false, stripCount:0, stripVisible:false, labels:[], activeLabel:null,
           titleDisplay:null, iframe:null, iframeTabs:[], iframeActive:null};
  var ws=document.querySelectorAll('.window');
  out.count=ws.length;
  if(!ws.length) return out;
  var w=ws[0];
  out.hasTabs=String(w.className).indexOf('has-tabs')!==-1;
  var strip=w.querySelector('.titlebar-tabs');
  if(strip){
    var bs=strip.querySelectorAll('button');
    out.stripCount=bs.length;
    out.stripVisible=strip.getBoundingClientRect().height>4;
    for(var i=0;i<bs.length;i++){
      out.labels.push((bs[i].textContent||'').trim());
      if(String(bs[i].className).indexOf('tb-active')!==-1) out.activeLabel=(bs[i].textContent||'').trim();
    }
  }
  var title=w.querySelector('.window-title');
  out.titleDisplay=title?getComputedStyle(title).display:'no-title';
  /* iframe.src is the ATTRIBUTE and never changes on in-frame navigation;
   * the live URL is contentWindow.location (same origin). Reading src made a
   * working tab click look like a no-op (q951). */
  var fr=w.querySelector('iframe');
  out.iframe=fr?String((function(){ try { return fr.contentWindow.location.href; } catch(e){ return fr.src; } })()):null;
  if(fr){
    try{
      var d=fr.contentDocument;
      var ul=d&&d.querySelector('ul.tabs');
      if(ul){
        var as=ul.querySelectorAll('a'); var L=[];
        for(var q=0;q<as.length;q++) L.push(as[q].textContent.trim());
        out.iframeTabs=L;
        var act=ul.querySelector('li.active a');
        out.iframeActive=act?act.textContent.trim():null;
      }
    }catch(e){}
  }
  return out;
})()`;

const JS_CLICK_MIRROR = (idx) => `return (function(){
  var w=document.querySelector('.window'); if(!w) return 'no-window';
  var strip=w.querySelector('.titlebar-tabs'); if(!strip) return 'no-strip';
  var bs=strip.querySelectorAll('button'); if(!bs[${idx}]) return 'no-item';
  var lab=(bs[${idx}].textContent||'').trim(); bs[${idx}].click(); return lab;
})()`;

function shot(sid, name) {
    if (!SHOTS) return Promise.resolve();
    fs.mkdirSync(SHOTS, { recursive: true });
    return lib.wd('GET', `/session/${sid}/screenshot`).then(r => {
        fs.writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(JSON.parse(r.body).value, 'base64'));
    }).catch(() => {});
}

const results = [];
let pass = 0, fail = 0;
function rec(name, ok, detail) {
    results.push({ check: name, ok: ok, detail: detail });
    if (ok) { pass++; console.log(`[td] PASS ${name} ${detail || ''}`.trim()); }
    else { fail++; console.log(`[td] FAIL ${name} ${detail || ''}`.trim()); }
}

/* settle poll: has-tabs flips for one scan tick while an iframe navigates */
async function settle(sid, want, tries) {
    let st = null;
    for (let i = 0; i < (tries || 12); i++) {
        st = await lib.exec(sid, JS_STATE);
        const ok = want ? (st.stripCount > 1 && st.titleDisplay === 'none') : (st.stripCount === 0);
        if (ok) return st;
        await lib.sleep(600);
    }
    return st;
}

(async () => {
    const sid = await lib.startGecko().then(() => lib.newSession());
    try {
        await lib.login(sid);
        await lib.nav(sid, `http://${HOST}/cgi-bin/luci/`);
        await lib.sleep(2500);
        const menuCount = await lib.exec(sid, JS_MENU_COUNT);
        rec('menu-declares-tabs', menuCount > 1, `menuCount=${menuCount}`);

        /* entry 1: start menu -> real click */
        await lib.exec(sid, "return (function(){var b=document.querySelector('#btn-start');if(b)b.click();return 'ok';})()");
        await lib.sleep(1200);
        const entry = await lib.exec(sid, `return (function(){
          var items=document.querySelectorAll('.menu-item');
          for(var i=0;i<items.length;i++){var t=items[i].textContent||'';
            if(t.indexOf('OAF')!==-1||t.indexOf('行为管理')!==-1){items[i].click();return t.trim();}}
          return 'no-item';})()`);
        let st = await settle(sid, true);
        rec('startmenu-strip', st.stripCount === menuCount && st.stripVisible && st.titleDisplay === 'none',
            `entry=${entry} strip=${st.stripCount}/${menuCount} visible=${st.stripVisible} title=${st.titleDisplay} hasTabs=${st.hasTabs}`);
        rec('startmenu-mirror-matches-iframe', JSON.stringify(st.labels) === JSON.stringify(st.iframeTabs),
            `mirror=${JSON.stringify(st.labels.slice(0, 3))}... iframe=${JSON.stringify(st.iframeTabs.slice(0, 3))}...`);
        rec('startmenu-active-matches', !!st.activeLabel && st.activeLabel === st.iframeActive,
            `mirrorActive=${JSON.stringify(st.activeLabel)} iframeActive=${JSON.stringify(st.iframeActive)}`);
        await shot(sid, 'r6-startmenu');

        /* click the alias tab through the titlebar mirror */
        const before = st.iframe;
        const clicked = await lib.exec(sid, JS_CLICK_MIRROR(2));
        /* a mirror click drives the iframe; wait for the URL to move instead of
         * assuming one tick is enough */
        for (let i = 0; i < 20; i++) {
            st = await lib.exec(sid, JS_STATE);
            if (st.iframe && st.iframe !== before) break;
            await lib.sleep(600);
        }
        st = await settle(sid, true);
        rec('mirror-click-navigates', !!st.iframe && st.iframe !== before,
            `clicked=${clicked} url=${String(st.iframe || '').replace(/^https?:\/\/[^/]+/, '')}`);
        rec('mirror-click-keeps-strip', st.stripCount === menuCount && st.stripVisible && st.titleDisplay === 'none',
            `strip=${st.stripCount}/${menuCount} visible=${st.stripVisible} title=${st.titleDisplay}`);
        rec('mirror-click-active-follows', st.activeLabel === clicked,
            `active=${JSON.stringify(st.activeLabel)} clicked=${JSON.stringify(clicked)}`);
        await shot(sid, 'r6-after-click');

        /* entry 2: direct page URL (theme opens it as a window; ?app= is eaten
         * by the quickstart root redirect on iStoreOS) */
        await lib.nav(sid, `http://${HOST}/cgi-bin/luci/${APP}`);
        await lib.sleep(4000);
        st = await settle(sid, true);
        rec('directurl-strip', st.stripCount === menuCount && st.stripVisible && st.titleDisplay === 'none',
            `strip=${st.stripCount}/${menuCount} visible=${st.stripVisible} title=${st.titleDisplay} windows=${st.count}`);
        await shot(sid, 'r6-directurl');

        /* negative control: a page that must NOT show a strip */
        await lib.nav(sid, `http://${HOST}/cgi-bin/luci/admin/status/overview`);
        await lib.sleep(4000);
        st = await settle(sid, false, 6);
        rec('no-tab-page-shows-title', st.stripCount === 0 && st.titleDisplay !== 'none',
            `strip=${st.stripCount} title=${st.titleDisplay}`);

        await lib.finish(sid);
        console.log(`[td] summary pass=${pass} fail=${fail}`);
        if (JSON_OUT) {
            fs.writeFileSync(JSON_OUT, JSON.stringify({ at: new Date().toISOString(), app: APP, menuCount: menuCount, results: results }, null, 1));
            console.log('[td] wrote ' + JSON_OUT);
        }
        process.exit(fail ? 1 : 0);
    } catch (e) {
        console.log('[td] FATAL ' + String(e.message).slice(0, 200));
        try { await lib.finish(sid); } catch (e2) {}
        process.exit(2);
    }
})();
