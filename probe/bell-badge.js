'use strict';
const http = require('http');
const lib = require('/media/cry/a62b1c0f-a5d0-465d-b6ea-61df65da43b8/branch/5.4LEDE/package/custom/luci-theme-desktop/probe/lib.js');
const { sleep, exec, nav, startGecko, login, finish } = lib;
function wd(m,p,b,t){return new Promise((res,rej)=>{const d=b?JSON.stringify(b):null;const r=http.request({host:'127.0.0.1',port:4444,path:p,method:m,headers:{'Content-Type':'application/json'}},s=>{let x='';s.on('data',c=>x+=c);s.on('end',()=>res({status:s.statusCode,body:x}));});r.setTimeout(t||30000,()=>r.destroy(new Error('t')));r.on('error',rej);if(d)r.write(d);r.end();});}
(async () => {
    await startGecko();
    const rs = await wd('POST','/session',{capabilities:{alwaysMatch:{pageLoadStrategy:'none','moz:firefoxOptions':{args:['--headless','--width=420','--height=800']}}}},90000);
    const sid = JSON.parse(rs.body).value.sessionId;
    await login(sid);
    const R = `http://${lib.ROUTER}`;
    // create pending changes (saved, not applied) → count >= 1
    await nav(sid, `${R}/cgi-bin/luci/admin/system/system?embed=1`); await sleep(4500);
    await exec(sid, `return (function(){ var sels=document.querySelectorAll('select'); for(var i=0;i<sels.length;i++){ if(sels[i].id.indexOf('_lang')!==-1){ sels[i].value=(sels[i].value==='zh_cn')?'en':'zh_cn'; break; } } return 'set'; })()`);
    await exec(sid, `return (function(){ var b=document.querySelector('input.cbi-button-save,button.cbi-button-save'); if(!b) return 'no-save'; b.click(); return 'saved'; })()`);
    await sleep(3000);
    await nav(sid, `${R}/cgi-bin/luci/`); await sleep(12000);
    // open the switcher and check the bell badge
    await exec(sid, `return (function(){ if (LuCIDesktop.mobile) LuCIDesktop.mobile.openSwitcher(); return 'open'; })()`);
    await sleep(1200);
    console.log('[badge]', await exec(sid, `return (function(){
        var b = document.querySelector('.switcher-bell-badge');
        return JSON.stringify({
            exists: !!b,
            text: b ? b.textContent : null,
            hidden: b ? b.hidden : null,
            count: (window.LuCIDesktop && typeof LuCIDesktop.notificationCount === 'function') ? LuCIDesktop.notificationCount() : 'n/a'
        });
    })()`), '(expect exists, text=1, hidden=false, count=1)');
    // dismiss all → badge should drop (via desktop:toast-count listener)
    await exec(sid, `return (function(){ if (TrayManager) TrayManager.dismissAll(); return 'dismissed'; })()`);
    await sleep(600);
    console.log('[after-dismiss]', await exec(sid, `return (function(){
        var b = document.querySelector('.switcher-bell-badge');
        return JSON.stringify({text: b ? b.textContent : null, hidden: b ? b.hidden : null});
    })()`), '(badge falls back to unsaved-changes count, still 1)');
    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
