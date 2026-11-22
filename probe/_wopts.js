/* _wopts.js — clock option scoping + card bg application check. */
'use strict';
const fs = require('fs');
const lib = require('./lib.js');
const HOST = process.env.PROBE_ROUTER || lib.ROUTER;
const OUT = '/tmp/wopts';

const JS_DIS = `return (function(){
  function st(k){ var el=document.querySelector('.widget-options input[data-option-key="'+k+'"]');
    return el? {disabled: !!el.disabled, value: el.value} : null; }
  var sel=document.querySelector('.widget-options select[data-option-key="mode"]');
  return {mode: sel?sel.value:null, fg: st('fg'), bg: st('bg')};
})()`;

const JS_SETMODE = `return (function(){
  var sel=document.querySelector('.widget-options select[data-option-key="mode"]');
  if(!sel) return 'no-select';
  sel.value='digital';
  sel.dispatchEvent(new Event('change',{bubbles:true}));
  return 'set';
})()`;

const JS_SETMODE_ANALOG = `return (function(){
  var sel=document.querySelector('.widget-options select[data-option-key="mode"]');
  if(!sel) return 'no-select';
  sel.value='analog';
  sel.dispatchEvent(new Event('change',{bubbles:true}));
  return 'set';
})()`;

const JS_BG = `return (function(){
  var el=document.querySelector('.widget-sysinfo')||document.querySelector('.widget-card');
  if(!el) return {err:'no-card'};
  var cs=getComputedStyle(el);
  return {bg: cs.backgroundColor, cls: el.className};
})()`;

const JS_SETBG = `return (function(){
  var inp=document.querySelector('.widget-options input[data-option-key="bg"]');
  if(!inp) return 'no-input';
  inp.value='#ff0000';
  inp.dispatchEvent(new Event('input',{bubbles:true}));
  inp.dispatchEvent(new Event('change',{bubbles:true}));
  return 'set';
})()`;

async function shot(sid, n) {
    const r = await lib.wd('GET', `/session/${sid}/screenshot`);
    fs.writeFileSync(`${OUT}/${n}.png`, Buffer.from(JSON.parse(r.body).value, 'base64'));
}

(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const sid = await lib.startGecko().then(() => lib.newSession());
    try {
        await lib.login(sid);
        await lib.nav(sid, `http://${HOST}/cgi-bin/luci/`);
        await lib.sleep(3000);
        console.log('[w] open settings:', await lib.exec(sid, "return (function(){try{WidgetManager.openSettings();return 'ok';}catch(e){return 'fail:'+e.message;}})()"));
        await lib.sleep(1200);
        // clock tab
        console.log('[w] clock tab:', await lib.exec(sid, "return (function(){var t=document.querySelector('.widget-settings-tab[data-tab=\\\"desktop-clock\\\"]'); if(!t) return 'no-tab'; t.click(); return 'clicked';})()"));
        await lib.sleep(800);
        console.log('[w] analog opts:', JSON.stringify(await lib.exec(sid, JS_DIS)));
        await shot(sid, 'clock-analog-opts');
        console.log('[w] set digital:', await lib.exec(sid, JS_SETMODE));
        await lib.sleep(1500);
        console.log('[w] digital opts:', JSON.stringify(await lib.exec(sid, JS_DIS)));
        await shot(sid, 'clock-digital-opts');
        await lib.exec(sid, JS_SETMODE_ANALOG);
        await lib.sleep(1000);

        // sysinfo tab + bg red
        console.log('[w] sysinfo tab:', await lib.exec(sid, "return (function(){var t=document.querySelector('.widget-settings-tab[data-tab=\\\"system-info\\\"]'); if(!t) return 'no-tab'; t.click(); return 'clicked';})()"));
        await lib.sleep(800);
        console.log('[w] bg before:', JSON.stringify(await lib.exec(sid, JS_BG)));
        console.log('[w] set red:', await lib.exec(sid, JS_SETBG));
        await lib.sleep(1600);
        console.log('[w] bg after:', JSON.stringify(await lib.exec(sid, JS_BG)));
        await shot(sid, 'sysinfo-red');
        await lib.finish(sid);
        process.exit(0);
    } catch (e) {
        console.log('[w] FATAL', String(e.message).slice(0, 200));
        try { await lib.finish(sid); } catch (e2) {}
        process.exit(2);
    }
})();
