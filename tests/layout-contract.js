#!/usr/bin/env node
/* Layout contract test.
 * Global invariants, one fixture per representative page. Adding a page just
 * drops an HTML snapshot into tests/fixtures/pages - no new assertions.
 */
const http = require('http'), fs = require('fs'), path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const HTDOCS = path.join(ROOT, 'files', 'htdocs');
const PAGES = path.join(__dirname, 'fixtures', 'pages');
const MIME = { '.css':'text/css', '.js':'application/javascript', '.png':'image/png',
               '.svg':'image/svg+xml', '.woff2':'font/woff2', '.woff':'font/woff',
               '.ttf':'font/ttf', '.gif':'image/gif', '.html':'text/html' };

function serve() {
  return new Promise(res => {
    const s = http.createServer((req, r) => {
      const u = decodeURIComponent(req.url.split('?')[0]);
      const tryFile = (base, p) => {
        if (p.indexOf('..') !== -1) return false;
        const f = path.join(base, p);
        if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return false;
        r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
        r.end(fs.readFileSync(f)); return true;
      };
      if (u.indexOf('/luci-static/desktop/') === 0 && tryFile(HTDOCS, u.slice('/luci-static/desktop/'.length))) return;
      if (u.indexOf('/pages/') === 0 && tryFile(PAGES, u.slice(7))) return;
      r.writeHead(404); r.end('');
    });
    s.listen(0, '127.0.0.1', () => res(s));
  });
}

const PORT = 4600;
function wd(m, p, b) {
  return new Promise((res, rej) => {
    const d = b ? JSON.stringify(b) : null;
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method: m,
      headers: d ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(d) } : {} },
      x => { let s = ''; x.on('data', c => s += c); x.on('end', () => res(s ? JSON.parse(s) : null)); });
    r.on('error', rej); if (d) r.write(d); r.end();
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ASSERT = `var out=[];var vw=document.documentElement.clientWidth;
out.push({n:'no-h-overflow',ok:document.documentElement.scrollWidth<=vw+2,i:document.documentElement.scrollWidth+'/'+vw});
var tds=document.querySelectorAll('.cbi-section-table td'),bad=0;for(var i=0;i<tds.length;i++){if(getComputedStyle(tds[i]).display!=='table-cell')bad++;}
out.push({n:'table-cells',ok:bad===0,i:bad+'/'+tds.length});
var dls=document.querySelectorAll('[data-dynlist]'),wrap=0,pairs=0,badDetail='';
for(var i=0;i<dls.length;i++){var ins=dls[i].querySelectorAll('input[type=text]');for(var j=0;j<ins.length;j++){var ic=ins[j].nextElementSibling;if(ic&&ic.tagName==='IMG'){pairs++;var a=ins[j].getBoundingClientRect(),b=ic.getBoundingClientRect();if(b.left<=a.left+10||Math.abs(a.top-b.top)>20){wrap++;if(wrap===1){badDetail=Math.round(a.top)+'/'+Math.round(b.top)+' r'+Math.round(a.right)+' l'+Math.round(b.left);}}}}}
out.push({n:'dynlist-inline',ok:wrap===0,i:wrap+'/'+pairs+(badDetail?(' ['+badDetail+']'):'')});
var rows=document.querySelectorAll('.cbi-value'),off=0,checked=0;
for(var i=0;i<rows.length;i++){var t=rows[i].querySelector('.cbi-value-title'),f=rows[i].querySelector('.cbi-value-field');if(!t||!f)continue;if(f.querySelector('table,[data-dynlist],input[type=file]'))continue;checked++;var tr=rows[i].getBoundingClientRect(),tt=t.getBoundingClientRect(),tf=f.getBoundingClientRect();var cs=getComputedStyle(rows[i]),padL=parseFloat(cs.paddingLeft)||0;if(Math.abs(tt.top-tf.top)>6){if(tt.left>tr.left+padL+6)off++;}else{if(tt.right>tf.left+2)off++;}}
out.push({n:'rows-aligned',ok:off===0,i:off+'/'+checked});
var vis=0,bars=document.querySelectorAll('ul.tabs,ul.cbi-tabmenu,ul.nav-tabs');for(var i=0;i<bars.length;i++){if(getComputedStyle(bars[i]).display!=='none')vis++;}
out.push({n:'tab-bars<=1',ok:vis<=1,i:vis});
return JSON.stringify({w:vw,res:out});`;

(async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const gd = spawn('geckodriver', ['--port', String(PORT)], { stdio: 'ignore' });
  let sid = null, failed = 0;
  const files = fs.readdirSync(PAGES).filter(f => f.endsWith('.html')).sort();
  try {
    for (let i = 0; i < 60; i++) { try { await wd('GET', '/status'); break; } catch (e) { await sleep(200); } }
    const s = await wd('POST', '/session', { capabilities: { alwaysMatch: {
      browserName: 'firefox',
      'moz:firefoxOptions': { args: ['--headless', '--width=390', '--height=844'] } } } });
    sid = s.value.sessionId;
    // phone + "desktop site"/tablet width: the 768-1024 band uses its own
    // compact row rules, and a regression there is invisible at 390
    const WIDTHS = [390, 980];
    for (const f of files) {
     for (const vw of WIDTHS) {
      await wd('POST', '/session/' + sid + '/window/rect', { width: vw, height: 900 });
      await wd('POST', '/session/' + sid + '/url', { url: base + '/pages/' + f });
      await sleep(1200);
      const r = await wd('POST', '/session/' + sid + '/execute/sync', { script: ASSERT, args: [] });
      if (!r || !r.value) { console.log('FAIL ' + f + ' (no result)'); failed++; continue; }
      const data = JSON.parse(r.value);
      const bad = data.res.filter(x => !x.ok);
      const tag = f + '@' + vw;
      if (bad.length) {
        failed++;
        console.log('FAIL ' + tag + '  (' + bad.map(b => b.n + '=' + b.i).join(', ') + ')');
      } else {
        console.log('ok   ' + tag + '  (' + data.res.map(b => b.n + '=' + b.i).join(', ') + ')');
      }
     }
    }
  } catch (e) {
    console.log('ERROR ' + e.message); failed++;
  } finally {
    if (sid) { try { await wd('DELETE', '/session/' + sid); } catch (e) {} }
    gd.kill('SIGKILL'); server.close();
  }
  console.log(failed ? ('\n' + failed + ' fixture(s) failed') : '\nall fixtures passed');
  process.exit(failed ? 1 : 0);
})();
