/* Debug gate: runtime console.log/debug calls are routed through DBG().
   Silent by default; enable per browser with:
     localStorage.setItem('luci-desktop-dbg','1') + reload   (sticky)
     ...?dbg=1                                               (one-shot)
   Toggle from console: DBG.set(true) / DBG.set(false)
   console.error/warn stay direct on purpose (errors must surface).
   Added in 0.1.0-248. See plans/01-console-log-dbg.md. */
(function() {
    var want = false;
    try { want = localStorage.getItem('luci-desktop-dbg') === '1'; } catch (e) {}
    if (!want) try { want = /(?:^|[?&])dbg=1(?:&|$)/.test(String(window.location.search || '')); } catch (e) {}
    window.DBG = function() {
        if (!want) return;
        try { console.log.apply(console, arguments); } catch (e) {}
    };
    window.DBG.set = function(on) {
        want = !!on;
        try { localStorage.setItem('luci-desktop-dbg', want ? '1' : '0'); } catch (e) {}
        try { console.warn('[dbg] luci-theme-desktop debug output ' + (want ? 'ON' : 'off')); } catch (e) {}
    };
})();

/* Layout diagnostic overlay: open any page with ?diag=1 to see what the
 * browser actually reports (viewport, which breakpoint matched, label
 * column width). Useful when a screenshot and the measurement disagree.
 * Toggle off by removing the parameter. */
(function() {
    function want() {
        try {
            if (/(?:^|[?&])diag=1(?:&|$)/.test(String(window.location.search || ''))) return true;
            var p = window.parent;
            if (p && p !== window && p.location && /(?:^|[?&])diag=1(?:&|$)/.test(String(p.location.search || ''))) return true;
        } catch (e) {}
        return false;
    }
    function ver() {
        try {
            if (window.__DESKTOP_THEME_VER__) return window.__DESKTOP_THEME_VER__;
            var p = window.parent;
            if (p && p.__DESKTOP_THEME_VER__) return p.__DESKTOP_THEME_VER__;
        } catch (e) {}
        try {
            var l = document.querySelector('link[href*="cascade.css"]');
            var m = l && /v=([0-9.]+-[0-9]+)/.exec(l.getAttribute('href'));
            return m ? m[1] : '?';
        } catch (e) { return '?'; }
    }
    function metrics() {
        var d = document.documentElement;
        var out = [];
        out.push('ver ' + ver() + '  ' + window.innerWidth + 'x' + window.innerHeight + ' dpr' + (window.devicePixelRatio || 1).toFixed(2));
        out.push('mq767 ' + (window.matchMedia('(max-width: 767px)').matches ? 'Y' : 'n') +
                 '  mq768-1024 ' + (window.matchMedia('(min-width: 768px) and (max-width: 1024px)').matches ? 'Y' : 'n'));
        var rows = document.querySelectorAll('.cbi-value');
        var lab = null, fld = null;
        for (var i = 0; i < rows.length; i++) {
            var t = rows[i].querySelector('.cbi-value-title');
            if (t && t.textContent.indexOf('本地时间') >= 0) { lab = t; fld = rows[i].querySelector('.cbi-value-field'); break; }
        }
        if (lab) {
            var cs = getComputedStyle(lab);
            out.push('label ' + Math.round(lab.getBoundingClientRect().width) + 'px left' +
                     Math.round(lab.getBoundingClientRect().left) + ' align' + cs.textAlign +
                     '  field ' + (fld ? Math.round(fld.getBoundingClientRect().left) : '?'));
        } else {
            out.push('no .cbi-value row here');
        }
        out.push('doc ' + d.clientWidth + '/' + d.scrollWidth);
        return out;
    }
    function render() {
        var el = document.getElementById('desktop-diag');
        if (!el) {
            el = document.createElement('div');
            el.id = 'desktop-diag';
            el.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99999;background:rgba(0,0,0,.82);' +
                'color:#0f0;font:11px/1.45 monospace;padding:6px 8px;border-radius:6px;max-width:92%;' +
                'white-space:pre;pointer-events:none';
            (document.body || document.documentElement).appendChild(el);
        }
        el.textContent = metrics().join('\n');
    }
    if (!want()) return;
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function() { render(); setInterval(render, 1000); });
    } else {
        render(); setInterval(render, 1000);
    }
})();
