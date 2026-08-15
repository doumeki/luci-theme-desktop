'use strict';
const http = require('http');
const lib = require('/media/cry/a62b1c0f-a5d0-465d-b6ea-61df65da43b8/branch/5.4LEDE/package/custom/luci-theme-desktop/probe/lib.js');
const { sleep, exec, nav, startGecko, login, finish } = lib;
function wd(m,p,b,t){return new Promise((res,rej)=>{const d=b?JSON.stringify(b):null;const r=http.request({host:'127.0.0.1',port:4444,path:p,method:m,headers:{'Content-Type':'application/json'}},s=>{let x='';s.on('data',c=>x+=c);s.on('end',()=>res({status:s.statusCode,body:x}));});r.setTimeout(t||30000,()=>r.destroy(new Error('t')));r.on('error',rej);if(d)r.write(d);r.end();});}
async function sess(w, h) {
    const rs = await wd('POST','/session',{capabilities:{alwaysMatch:{pageLoadStrategy:'none','moz:firefoxOptions':{args:['--headless',`--width=${w}`,`--height=${h}`]}}}},90000);
    return JSON.parse(rs.body).value.sessionId;
}
(async () => {
    await startGecko();
    const R = `http://${lib.ROUTER}`;
    // ===== desktop: create note =====
    const dsid = await sess(1600, 900);
    await login(dsid);
    await nav(dsid, `${R}/cgi-bin/luci/`); await sleep(9000);
    await exec(dsid, `return (function(){ WidgetManager.enable('sticky-note', {}, false); return 'enabled'; })()`);
    await sleep(1500);
    await exec(dsid, `return (function(){
        var el = document.querySelector('.widget-sticky-note .sticky-body');
        el.textContent = 'cross-view test';
        el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('blur'));
        return 'typed';
    })()`);
    await sleep(1500);
    console.log('[1 desktop create]', await exec(dsid, `return (function(){ var c = JSON.parse(document.getElementById('desktop-config').textContent); var m = c.stickysync||{}; return JSON.stringify({entries: Object.keys(m).length, content: (Object.values(m)[0]||{}).content}); })()`));
    await wd('DELETE','/session/'+dsid,null,5000).catch(()=>{});
    // ===== mobile: reconcile should show it =====
    const msid = await sess(420, 800);
    await login(msid);
    await nav(msid, `${R}/cgi-bin/luci/`); await sleep(13000);
    console.log('[2 mobile sees]', await exec(msid, `return (function(){
        var notes = [];
        document.querySelectorAll('.widget-sticky-note').forEach(function(el){
            if (el.style.display === 'none') { notes.push('(hidden)'); return; }
            var b = el.querySelector('.sticky-body'); notes.push(b ? b.textContent : '');
        });
        return JSON.stringify(notes);
    })()`), '(expect ["cross-view test"])');
    // ===== mobile: edit content =====
    await exec(msid, `return (function(){
        var el = document.querySelector('.widget-sticky-note .sticky-body');
        el.textContent = 'edited on mobile';
        el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('blur'));
        return 'edited';
    })()`);
    await sleep(1500);
    await exec(msid, `return (function(){
        // hide on mobile via the option (all instances of the type)
        WidgetManager._instancesOf('sticky-note').forEach(function(iid){ WidgetManager.instances[iid].data.mobileHidden = true; });
        WidgetManager.saveConfig();
        WidgetManager._instancesOf('sticky-note').forEach(function(iid){ var inst = WidgetManager.instances[iid]; WidgetManager._render(WidgetManager.registry['sticky-note'], inst.el, inst.data, inst._api); });
        return 'hidden';
    })()`);
    await sleep(800);
    console.log('[3 mobile hidden]', await exec(msid, `return (function(){
        var notes = [];
        document.querySelectorAll('.widget-sticky-note').forEach(function(el){
            notes.push(el.style.display === 'none' ? '(hidden)' : (el.querySelector('.sticky-body')||{}).textContent || '');
        });
        return JSON.stringify(notes);
    })()`), '(expect all (hidden))');
    await wd('DELETE','/session/'+msid,null,5000).catch(()=>{});
    // ===== desktop: re-check content synced back + delete =====
    const dsid2 = await sess(1600, 900);
    await login(dsid2);
    await nav(dsid2, `${R}/cgi-bin/luci/`); await sleep(10000);
    console.log('[4 desktop content]', await exec(dsid2, `return (function(){
        var notes = [];
        document.querySelectorAll('.widget-sticky-note').forEach(function(el){
            var b = el.querySelector('.sticky-body'); notes.push(b ? b.textContent : '');
        });
        var c = JSON.parse(document.getElementById('desktop-config').textContent);
        return JSON.stringify({notes: notes, entries: Object.keys(c.stickysync||{}).length});
    })()`), '(expect ["edited on mobile"] — content synced back)');
    await exec(dsid2, `return (function(){
        WidgetManager._instancesOf('sticky-note').forEach(function(iid){ WidgetManager.disable(iid); });
        return 'deleted';
    })()`);
    await sleep(1500);
    console.log('[5 after delete]', await exec(dsid2, `return (function(){ var c = JSON.parse(document.getElementById('desktop-config').textContent); return JSON.stringify({entries: Object.keys(c.stickysync||{}).length}); })()`), '(expect 0 — shared entry removed)');
    await wd('DELETE','/session/'+dsid2,null,5000).catch(()=>{});
    await finish(msid).catch(()=>{});
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
