'use strict';
const http = require('http');
const lib = require('/media/cry/a62b1c0f-a5d0-465d-b6ea-61df65da43b8/branch/5.4LEDE/package/custom/luci-theme-desktop/probe/lib.js');
const { sleep, exec, nav, startGecko, login, finish } = lib;
function wd(m,p,b,t){return new Promise((res,rej)=>{const d=b?JSON.stringify(b):null;const r=http.request({host:'127.0.0.1',port:4444,path:p,method:m,headers:{'Content-Type':'application/json'}},s=>{let x='';s.on('data',c=>x+=c);s.on('end',()=>res({status:s.statusCode,body:x}));});r.setTimeout(t||30000,()=>r.destroy(new Error('t')));r.on('error',rej);if(d)r.write(d);r.end();});}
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
    const R = `http://${lib.ROUTER}`;
    const rs = await wd('POST','/session',{capabilities:{alwaysMatch:{pageLoadStrategy:'none','moz:firefoxOptions':{args:['--headless','--width=1100','--height=800']}}}},90000);
    const s = JSON.parse(rs.body).value.sessionId;
    await login(s);
    await nav(s, `${R}/cgi-bin/luci/`); await sleep(13000);
    console.log('[1 desktop load]', await dumpVis(s));
    // type into slot 1 → input save → file write
    await exec(s, `return (function(){ var b=document.querySelector('.widget-sticky-note[data-widget-id="sticky-note-1"] .sticky-body'); b.textContent='FILE-TEST'; b.dispatchEvent(new Event('input')); return 't'; })()`);
    await sleep(4000);
    console.log('[2 typed FILE-TEST into slot1]');
    await wd('DELETE','/session/'+s,null,5000).catch(()=>{});
    await finish(s).catch(()=>{});
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
