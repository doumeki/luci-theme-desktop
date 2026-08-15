'use strict';
/* sticky-style-share.js — 共享样式模型验证（v5）：
 * opacity/clickThrough 存在共享 stickysync 条目，桌面改动 → 移动端一致；
 * 尺寸/位置/缩放 per-view（不共享）。
 * 用法: PROBE_ROUTER=... PROBE_SSH=... PROBE_SSH_KEY=... node probe/sticky-style-share.js
 */
const http = require('http');
const lib = require('/media/cry/a62b1c0f-a5d0-465d-b6ea-61df65da43b8/branch/5.4LEDE/package/custom/luci-theme-desktop/probe/lib.js');
const { sleep, exec, nav, startGecko, login, finish } = lib;
function wd(m,p,b,t){return new Promise((res,rej)=>{const d=b?JSON.stringify(b):null;const r=http.request({host:'127.0.0.1',port:4444,path:p,method:m,headers:{'Content-Type':'application/json'}},s=>{let x='';s.on('data',c=>x+=c);s.on('end',()=>res({status:s.statusCode,body:x}));});r.setTimeout(t||30000,()=>r.destroy(new Error('t')));r.on('error',rej);if(d)r.write(d);r.end();});}
const R = () => `http://${lib.ROUTER}`;
async function open(w,h){const rs=await wd('POST','/session',{capabilities:{alwaysMatch:{pageLoadStrategy:'none','moz:firefoxOptions':{args:['--headless',`--width=${w}`,`--height=${h}`]}}}},90000);const s=JSON.parse(rs.body).value.sessionId;await login(s);await nav(s,`${R()}/cgi-bin/luci/`);await sleep(13000);return s;}
const styleOf = (s, slot) => exec(s, `return (function(){
    var el = document.querySelector('.widget-sticky-note[data-widget-id="${slot}"]');
    if (!el) return JSON.stringify({present:false});
    return JSON.stringify({present:true, bgAlpha: el.style.getPropertyValue('--widget-bg-alpha'), pointerEvents: el.style.pointerEvents});
})()`);
(async () => {
    await startGecko();
    const d = await open(1100, 800);
    await exec(d, `return (function(){ WidgetManager.setOpacity('sticky-note-1', 0.4); return 'ok'; })()`);
    await exec(d, `return (function(){ WidgetManager.setClickThrough('sticky-note-1', true); return 'ok'; })()`);
    await sleep(4000);
    console.log('[1 desktop styled]', await styleOf(d, 'sticky-note-1'));
    await wd('DELETE','/session/'+d,null,5000).catch(()=>{});
    await finish(d).catch(()=>{});
    const m = await open(420, 800);
    console.log('[2 mobile after desktop style]', await styleOf(m, 'sticky-note-1'));
    await wd('DELETE','/session/'+m,null,5000).catch(()=>{});
    await finish(m).catch(()=>{});
})().catch(e => { console.error('FATAL: ' + e.message); process.exit(1); });
