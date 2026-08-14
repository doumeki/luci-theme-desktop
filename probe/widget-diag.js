/* Diagnose why widgets don't render in headless: widget-layer, WidgetManager,
 * config state, JS errors (via injected onerror + reload).
 * Usage: node probe/widget-diag.js */
'use strict';
const lib = require('./lib.js');
const { sleep, exec, nav, startGecko, newSession, login, assertTheme, finish } = lib;

(async () => {
    await startGecko();
    const sid = await newSession();
    await login(sid);
    // inject error capture, then load the shell page
    await exec(sid, `return window.name;`);   // warm up
    await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/`);
    await sleep(4000);
    await exec(sid, `return (function(){window.__errs=[];window.addEventListener('error',function(e){window.__errs.push((e.message||'')+' @ '+(e.filename||'').split('/').pop()+':'+e.lineno);});return 1;})()`);
    await nav(sid, `http://${lib.ROUTER}/cgi-bin/luci/`);   // reload with capture
    await sleep(12000);
    await assertTheme(sid, 'desktop');
    const out = await exec(sid, `return (function(){
        var d=document, w=window, r=[];
        r.push('widget-layer: '+(d.getElementById('widget-layer')?'EXISTS':'NONE'));
        var wl=d.getElementById('widget-layer');
        if(wl) r.push('widget-layer html: "'+wl.innerHTML.slice(0,200)+'"');
        r.push('WidgetManager: '+(w.WidgetManager?'EXISTS':'NONE'));
        r.push('WM widgets state: '+(w.WidgetManager&&w.WidgetManager._instances?JSON.stringify(Object.keys(w.WidgetManager._instances)):'n/a'));
        r.push('errors: '+(w.__errs&&w.__errs.length?w.__errs.slice(0,5).join(' || '):'NONE'));
        var ls=null; try{ls=w.localStorage.getItem('desktop.widgets');}catch(e){}
        r.push('localStorage widgets: '+(ls?ls.slice(0,120):'EMPTY'));
        return r.join(String.fromCharCode(10));
    })()`);
    console.log(out);
    await finish(sid);
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
