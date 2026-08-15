'use strict';
const http = require('http');
const lib = require('/media/cry/a62b1c0f-a5d0-465d-b6ea-61df65da43b8/branch/5.4LEDE/package/custom/luci-theme-desktop/probe/lib.js');
const { sleep, exec, nav, startGecko, login, finish } = lib;
function wd(m,p,b,t){return new Promise((res,rej)=>{const d=b?JSON.stringify(b):null;const r=http.request({host:'127.0.0.1',port:4444,path:p,method:m,headers:{'Content-Type':'application/json'}},s=>{let x='';s.on('data',c=>x+=c);s.on('end',()=>res({status:s.statusCode,body:x}));});r.setTimeout(t||30000,()=>r.destroy(new Error('t')));r.on('error',rej);if(d)r.write(d);r.end();});}
async function sess(w,h){const rs=await wd('POST','/session',{capabilities:{alwaysMatch:{pageLoadStrategy:'none','moz:firefoxOptions':{args:['--headless',`--width=${w}`,`--height=${h}`]}}}},90000);return JSON.parse(rs.body).value.sessionId;}
const R = () => `http://${lib.ROUTER}`;
// visible slot map from actual DOM (data-widget-id)
const dumpVis = (s) => exec(s, `return (function(){
    var out = {};
    ['sticky-note-1','sticky-note-2','sticky-note-3'].forEach(function(slot){
        var el = document.querySelector('.widget-sticky-note[data-widget-id="'+slot+'"]');
        out[slot] = el ? (el.offsetParent !== null || el.getClientRects().length > 0) : false;
    });
    return JSON.stringify(out);
})()`);
(async () => {
    await startGecko();
    // ===== 1. DESKTOP fresh load: slots 1+3 visible (content preserved), slot 2 absent =====
    const d = await sess(1400, 900);
    await login(d);
    await nav(d, `${R()}/cgi-bin/luci/`); await sleep(13000);
    let vis = JSON.parse(await dumpVis(d));
    console.log('[1 desktop load]', JSON.stringify(vis));
    const txt = await exec(d, `return (function(){ var el=document.querySelector('.widget-sticky-note[data-widget-id="sticky-note-1"] .sticky-body'); return el?el.textContent:'NO-EL'; })()`);
    const txt3 = await exec(d, `return (function(){ var el=document.querySelector('.widget-sticky-note[data-widget-id="sticky-note-3"] .sticky-body'); return el?el.textContent:'NO-EL'; })()`);
    console.log('[1 texts] 1=' + txt + ' 3=' + txt3);
    await wd('DELETE','/session/'+d,null,5000).catch(()=>{});
    await finish(d).catch(()=>{});

    // ===== 2. MOBILE fresh load: same 1+3 =====
    const m = await sess(420, 800);
    await login(m);
    await nav(m, `${R()}/cgi-bin/luci/`); await sleep(13000);
    vis = JSON.parse(await dumpVis(m));
    console.log('[2 mobile load]', JSON.stringify(vis));
    // ===== 3. mobile closes slot 1 =====
    await exec(m, `return (function(){ WidgetManager.disable('sticky-note-1'); return 'c'; })()`);
    await sleep(3500);   // XHR persist
    vis = JSON.parse(await dumpVis(m));
    console.log('[3 mobile after close]', JSON.stringify(vis));
    await wd('DELETE','/session/'+m,null,5000).catch(()=>{});
    await finish(m).catch(()=>{});

    // ===== 4. DESKTOP reload: slot 1 must stay hidden (closed persisted, loadConfig restore must NOT clear it) =====
    const d2 = await sess(1400, 900);
    await login(d2);
    await nav(d2, `${R()}/cgi-bin/luci/`); await sleep(13000);
    vis = JSON.parse(await dumpVis(d2));
    console.log('[4 desktop reload (closed must survive)]', JSON.stringify(vis));
    await wd('DELETE','/session/'+d2,null,5000).catch(()=>{});
    await finish(d2).catch(()=>{});

    // ===== 5. desktop reopens slot 1 → appears on desktop =====
    const d3 = await sess(1400, 900);
    await login(d3);
    await nav(d3, `${R()}/cgi-bin/luci/`); await sleep(13000);
    await exec(d3, `return (function(){ WidgetManager.enable('sticky-note', {id:'sticky-note-1'}); return 'e'; })()`);
    await sleep(3500);
    vis = JSON.parse(await dumpVis(d3));
    console.log('[5 desktop reopen]', JSON.stringify(vis));
    await wd('DELETE','/session/'+d3,null,5000).catch(()=>{});
    await finish(d3).catch(()=>{});

    // ===== 6. MOBILE reload: slot 1 back =====
    const m2 = await sess(420, 800);
    await login(m2);
    await nav(m2, `${R()}/cgi-bin/luci/`); await sleep(13000);
    vis = JSON.parse(await dumpVis(m2));
    console.log('[6 mobile reload]', JSON.stringify(vis));
    await wd('DELETE','/session/'+m2,null,5000).catch(()=>{});
    await finish(m2).catch(()=>{});
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
