/* Desktop Theme - Iframe Bridge
 *
 * Connects the desktop shell to iframe content:
 *   - CSS injection to hide iframe-internal chrome
 *   - Link click interception → open in new window
 *   - Form submit interception
 *   - postMessage protocol for cross-window communication
 *
 * Depends on: shell.js, wm.js
 */
(function() {
    'use strict';

    // Third-party app user lists: the app force-cards the list below 768px
    // (.view-toggle hidden, #tableViewWrapper display:none !important) so
    // its own switchView() can't win either. On small screens take over the
    // toggle: drive body[data-appfilter-view] (cascade.css has matching
    // higher-specificity rules). Runs BEFORE the LuCIDesktop check — the
    // embedded page copy of this file loads without shell.js, so it must
    // not depend on the namespace. Buttons render late (arcombine), so
    // retry until they exist. Desktop (>768px) is untouched.
    function initAppfilterView(attempts) {
        if (window.innerWidth > 768) return;
        if (document.body && document.body.className.indexOf('embedded') === -1) return;
        var btnTable = document.getElementById('btnTableView');
        var btnCard = document.getElementById('btnCardView');
        if (!btnTable || !btnCard) {
            if ((attempts || 0) < 40) setTimeout(function() { initAppfilterView((attempts || 0) + 1); }, 500);
            return;
        }
        var setView = function(v) {
            document.body.setAttribute('data-appfilter-view', v);
        };
        btnTable.addEventListener('click', function() { setView('table'); });
        btnCard.addEventListener('click', function() { setView('card'); });
        setView('card');   // app's mobile default
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function() { initAppfilterView(0); });
    } else {
        initAppfilterView(0);
    }

    var DESKTOP = window.LuCIDesktop;
    if (!DESKTOP) {
        // Context triage (0.1.0-250, plans/01 #2): embedded-page copies run
        // without shell.js BY DESIGN (shell branch is never loaded there), so
        // a missing namespace in an embed context is normal flow, not an
        // incident - route it through the DBG gate. The shell-page copy
        // SHOULD always find the namespace (shell.js defines it before this
        // file loads); keep the loud console.error there as the sentinel.
        var embedCopy = /(?:^|[?&])embed=1(?:&|$)/.test(String(window.location.search || ''));
        var msg = 'iframe-bridge.js: LuCIDesktop namespace not found';
        if (embedCopy && typeof DBG === 'function') {
            DBG(msg);
        } else {
            console.error(msg);
        }
        return;
    }

    var messageRegistered = false;

    // Per-app CSS fixes for third-party apps rendered inside the shell.
    // Apps ship their own inline <style> blocks that can break inside the
    // desktop (e.g. passwall2's shunt-rule table flips to flex cards
    // below 1152px and hides the header row). These files are injected
    // AFTER the page loads, so they win the cascade over the app's inline
    // styles (later document order + the `body` prefix raises specificity
    // above the app's bare selectors — needed to beat its !important).
    // Convention: one file per app under files/htdocs/css/apps/; register
    // it here with a URL substring to match. See AGENTS.md.
    var APP_CSS = [
        {
            match: '/passwall2',
            file: '/luci-static/desktop/css/apps/passwall2-shunt.css',
            id: '__desktop-app-css-passwall2'
        },
        {
            // "运行日志" page: fill the window, no outer scroll (q1059).
            // The body class is applied below only when #log_textarea exists.
            match: '/passwall2',
            file: '/luci-static/desktop/css/apps/passwall2-log.css',
            id: '__desktop-app-css-passwall2-log'
        }
    ];

    // log page marker: flex layout needs a body class (no :has() dependency)
    var PSW_LOG_CLASS = 'desktop-psw-log';
    function applyPasswallLogFit(doc) {
        if (!doc || !doc.body) return;
        try {
            if (doc.getElementById('log_textarea'))
                doc.body.classList.add(PSW_LOG_CLASS);
            else
                doc.body.classList.remove(PSW_LOG_CLASS);
        } catch (e) {}
    }

    // passwall2 hides its table header below 1152px with
    //   #cbi-passwall2-acl .cbi-section-table-titles { display:none !important }
    // (view/passwall2/cbi/sortable.htm). An id + !important cannot be beaten by
    // an injected stylesheet, so in a desktop-shell window (~1100px) the ACL /
    // node tables lose their header row. Set the inline style instead - the
    // only thing that outranks it - and keep it applied while the app
    // re-renders rows.
    var PASSWALL_TABLE_SEL = '.cbi-section-table-titles,.cbi-section-table-row';

    function forcePasswallTables(doc) {
        if (!doc || !doc.defaultView) return;
        try {
            if (doc.defaultView.innerWidth > 1152) return;
            var rows = doc.querySelectorAll(PASSWALL_TABLE_SEL);
            for (var i = 0; i < rows.length; i++) {
                if (rows[i].style.getPropertyValue('display') !== 'table-row') {
                    rows[i].style.setProperty('display', 'table-row', 'important');
                }
            }
        } catch (e) {}
    }

    function watchPasswallTables(doc) {
        forcePasswallTables(doc);
        try {
            var mo = new MutationObserver(function() { forcePasswallTables(doc); });
            mo.observe(doc.body || doc, { childList: true, subtree: true });
        } catch (e) {}
        try {
            doc.defaultView.addEventListener('resize', function() { forcePasswallTables(doc); });
        } catch (e) {}
    }

    // Universal top-tab-bar rule injected into EVERY iframe (no per-app
    // adaptation): LuCI apps render their top tabs as ul.nav-tabs (old
    // CBI), ul.cbi-tabmenu (new CBI) or ul.tabs (custom apps like
    // AdGuardHome) — pin them so they stay visible while the page
    // scrolls in a short shell window. Each bar keeps its OWN background
    // (AdGuardHome's ul.tabs is white; CBI tabmenus carry theirs), so
    // scrolled content does not show through.
    var TOP_TAB_CSS = [
        'body ul.nav-tabs,',
        'body ul.cbi-tabmenu,',
        'body ul.tabs {',
        '    position: sticky !important;',
        '    top: 0 !important;',
        '    z-index: 60 !important;',
        '}',
        '/* new-CBI tabmenu is transparent — back it with the page',
        '   background (LuCI variable, follows light/dark themes) so',
        '   scrolled content never shows through while stuck */',
        'body ul.cbi-tabmenu {',
        '    background-color: var(--background-color, #f4f5f7) !important;',
        '}'
    ].join('\n');

    // Legacy (19.07-series) variant, selected by the era marker the embed
    // template publishes (window.__DESKTOP_LUCI_ERA__, see header.htm /
    // header.ut): on legacy LuCI ul.tabs is the dispatcher's page tab bar
    // (mirrored into the titlebar by wm.js) while ul.cbi-tabmenu is a
    // CONTENT tab inside CBI forms — content tabs must stay in the page
    // flow, so no sticky pinning and no background backplate for them.
    // An absent marker keeps TOP_TAB_CSS (modern behaviour, zero change).
    var TOP_TAB_CSS_LEGACY = [
        'body ul.tabs {',
        '    position: sticky !important;',
        '    top: 0 !important;',
        '    z-index: 60 !important;',
        '}'
    ].join('\n');

    // CSS rules injected into each iframe to suppress its own chrome
    var CHROME_HIDER_CSS = [
        'body > header { display: none !important; }',
        '.main-left { display: none !important; }',
        '.main > .main-left { display: none !important; }',
        'footer { display: none !important; }',
        'body > footer { display: none !important; }',
        '.breadcrumb { display: none !important; }',
        '#modemenu { display: none !important; }',
        '.showSide { display: none !important; }',
        '.darkMask { display: none !important; }',
        '.main-right { margin-left: 0 !important; }',
        '#maincontent > .container { margin-left: 0 !important; }',
        'body.embedded { padding-top: 0 !important; }'
    ].join('\n');

    function win_get(doc, el) {
    try { return doc.defaultView.getComputedStyle(el); } catch (e) { return null; }
}

    // ===== Injection contract =====
    // Every DOM change the bridge makes must be measurable and undoable.
    // A page that fails twice is marked "plain": the bridge stops touching
    // it and restores the page's own chrome, so the worst case is a
    // stock-LuCI-looking window instead of a broken one. This is also the
    // perf win: injections that would not change anything are skipped.
    var PAGE_COMPAT = Object.create(null);

    function compatPlainList() {
        try {
            if (window.parent && window.parent.__DESKTOP_COMPAT_PLAIN__) return window.parent.__DESKTOP_COMPAT_PLAIN__;
        } catch (e) {}
        try { return window.__DESKTOP_COMPAT_PLAIN__ || []; } catch (e) { return []; }
    }
    function stripLuci(p) {
        // uci pins are written without the /cgi-bin/luci prefix, the iframe
        // location has it
        return String(p || '').replace(/^\/cgi-bin\/luci/, '');
    }
    function isPinnedPlain(path) {
        var list = compatPlainList();
        var norm = stripLuci(path);
        for (var i = 0; i < list.length; i++) {
            var p = stripLuci(list[i]);
            if (!p) continue;
            if (norm === p || norm.indexOf(p) === 0) return true;
        }
        return false;
    }

    function pageKey(doc) {
        try { return (doc.defaultView && doc.defaultView.location.pathname) || ''; }
        catch (e) { return ''; }
    }
    function compatOf(doc) {
        var k = pageKey(doc);
        var rec = PAGE_COMPAT[k];
        if (!rec) rec = PAGE_COMPAT[k] = { plain: false, fails: [], oks: [] };
        return rec;
    }
    function isPlainDoc(doc) { return !!compatOf(doc).plain; }
    function noteFail(doc, name) {
        var rec = compatOf(doc);
        if (rec.fails.indexOf(name) === -1) rec.fails.push(name);
        if (rec.fails.length >= 2) rec.plain = true;
        return rec;
    }
    function noteOk(doc, name) {
        var rec = compatOf(doc);
        if (rec.oks.indexOf(name) === -1) rec.oks.push(name);
        return rec;
    }
    function undoChromeHider(doc) {
        try {
            var st = doc.getElementById && doc.getElementById('__desktop-chrome-hider');
            if (st && st.parentNode) st.parentNode.removeChild(st);
        } catch (e) {}
    }
    // called when a page turns plain: undo every structural change we made
    function enforcePlain(doc) {
        if (!isPlainDoc(doc)) return;
        doc.__tbPlain = true;          // wm.js reads this and stops mirroring
        try { doc.documentElement.classList.add('tb-plain'); } catch (eC) {}
        undoChromeHider(doc);

        try {
            var boxes = doc.querySelectorAll('.cbi-table-scroll');
            for (var i = 0; i < boxes.length; i++) {
                var box = boxes[i], t = box.querySelector('table');
                if (t && box.parentNode) {
                    box.parentNode.insertBefore(t, box);
                    box.parentNode.removeChild(box);
                }
            }
            var fixed = doc.querySelectorAll('.tb-overflow-fix');
            for (var j = 0; j < fixed.length; j++) {
                fixed[j].classList.remove('tb-overflow-fix', 'tb-overflow-grid', 'tb-overflow-flex');
            }
        } catch (e) {}
    }
    function guarded(doc, name, fn) {
        if (isPlainDoc(doc)) return null;
        var r = null;
        try { r = fn(); } catch (e) { noteFail(doc, name); return null; }
        if (r && r.ok === false) {
            try { if (r.undo) r.undo(); } catch (e2) {}
            noteFail(doc, name);
            return null;
        }
        noteOk(doc, name);
        return r;
    }

var IframeBridge = {
        init: function() {
            if (!messageRegistered) {
                window.addEventListener('message', this.handleMessage.bind(this));
                messageRegistered = true;
            }
        },

        // Inject CSS to hide the iframe page's internal chrome + pin the
        // app's top tab bar (universal, every iframe).
        injectChromeHider: function(doc) {
            var self = this;
            return guarded(doc, 'chrome', function() {
                // Prevent duplicate injection
                if (doc.querySelector('style#__desktop-chrome-hider')) return { ok: true };
                self._injectChromeHider(doc);
                return { ok: true, undo: function() { undoChromeHider(doc); } };
            });
        },

        _injectChromeHider: function(doc) {

            // Era gate (marker published by the embed template; absent →
            // modern): on legacy 19.07-series LuCI only the dispatcher page
            // tab bar (ul.tabs) counts as chrome; CBI content tabmenus
            // (ul.cbi-tabmenu) stay in the page flow — no sticky pinning,
            // no first-bar hiding (wm.js skips them on legacy too).
            var eraLegacy = false;
            try {
                /* defaultView for real documents; ownerDocument.defaultView
                   for the Element proxies the unit tests inject with. */
                var dv = doc.defaultView ||
                    (doc.ownerDocument && doc.ownerDocument.defaultView) || null;
                eraLegacy = !!(dv && dv.__DESKTOP_LUCI_ERA__ === 'legacy');
            } catch (eE) { eraLegacy = false; }
            var tabSel = eraLegacy ? 'ul.tabs'
                : 'ul.cbi-tabmenu, ul.tabs, ul.nav-tabs';

            // Use document.createElement (works for both Document and Element proxies)
            var style = document.createElement('style');
            style.id = '__desktop-chrome-hider';
            style.textContent = CHROME_HIDER_CSS + '\n\n' +
                (eraLegacy ? TOP_TAB_CSS_LEGACY : TOP_TAB_CSS);

            // doc.head works for Document; doc.querySelector('head') for Element proxies
            var head = doc.head || doc.querySelector('head');
            if (head) {
                head.appendChild(style);
            } else {
                // Fallback: append to the element itself
                doc.appendChild(style);
            }

            // Only the FIRST top tab bar (the page's main tab menu) may
            // stick: pages can carry additional ul.cbi-tabmenu/ul.tabs
            // inside forms — sticking all of them piles them on top of
            // each other at top:0 (2026-08-29: cbi-tabmenu appeared over
            // the main tabs). De-stick every later match.
            var cands = doc.querySelectorAll(tabSel);
            /* multi-tab chrome: the page's own top bar moves into the
               window titlebar (wm.js mirrors it), so hide the first
               bar here. Later matches stay (they are form sub-tabs).
               Inline !important beats the sticky rule of TOP_TAB_CSS. */
            if (cands.length > 0) {
                try { cands[0].style.setProperty('display', 'none', 'important'); } catch (err0) {}
            }
            if (cands.length > 1) {
                for (var i = 1; i < cands.length; i++) {
                    if (cands[i].style) {
                        cands[i].style.setProperty('position', 'static', 'important');
                        cands[i].style.setProperty('top', 'auto', 'important');
                    }
                }
            }
        },

        // Inject app-specific CSS fixes (see APP_CSS above). Dynamic:
        // the css file is fetched at runtime — if it is missing the fetch
        // fails silently and the page keeps the app's own styles (i.e.
        // deleting a file only reverts the fix, never breaks the page).
        injectAppCss: function(doc) {
            var href = '';
            try { href = doc.location ? doc.location.href : ''; } catch (e) {}
            var matchedPsw = false;
            for (var i = 0; i < APP_CSS.length; i++) {
                var entry = APP_CSS[i];
                // case-insensitive: urls like /AdGuardHome must match
                if (!entry || href.toLowerCase().indexOf(entry.match.toLowerCase()) === -1) continue;
                if (entry.match.toLowerCase() === '/passwall2') { watchPasswallTables(doc); matchedPsw = true; }
                if (doc.getElementById(entry.id)) continue;
                fetch(entry.file).then(function(r) {
                    return r.ok ? r.text() : null;
                }).then(function(css) {
                    if (!css) return;
                    var style = doc.createElement('style');
                    style.id = entry.id;
                    style.textContent = css;
                    var head = doc.head || doc.querySelector('head');
                    if (head) head.appendChild(style);
                }).catch(function() {});
                // keep going: several files may target the same app
            }
            if (matchedPsw) applyPasswallLogFit(doc);
        },

        // Inject click interceptor into iframe document
        //
        // General rules, not per-app heuristics: the embedded page must
        // behave exactly like vanilla LuCI, with only two deltas —
        //   1. nothing may open a new browser tab (redirect in-frame)
        //   2. embed=1 must survive navigation (href is repaired before
        //      the browser's default action runs)
        // Listening at the bubble phase lets the page's own handlers run
        // first; if one returns false (e.g. an inline onclick like
        // cbi_t_switch), defaultPrevented is set and we do nothing.
        // JS-driven navigations (location.href = …) never produce a click
        // event — those are covered by the header.htm bounce-back instead.
        injectLinkInterceptor: function(doc, winId, postMessageFn) {
            var sendMsg = postMessageFn || function(msg) {
                window.postMessage(msg, '*');
            };

            doc.addEventListener('click', function(e) {
                if (e.defaultPrevented) return;   // the page already decided
                var t = e.target;
                if (!t || typeof t.closest !== 'function') return;

                var a = t.closest('a[href]');
                if (a) {
                    var href = a.getAttribute('href');
                    if (!href) return;
                    var target = (a.getAttribute('target') || '').toLowerCase();
                    var escapes = target === '_blank' || target === '_new' || target === '_top' ||
                                  (target !== '' && target !== '_self' && target !== '_parent');
                    // marked-cross-origin popups that cannot render in the
                    // frame (cert wall / mixed content) go top-level too — so
                    // the in-app hijack below never sees them.
                    if (escapes && IframeBridge.topLevelTarget(href, doc)) {
                        e.preventDefault();
                        return;
                    }

                    if (escapes) {
                        // Would open a new browser tab — keep it in the app
                        // frame instead. External links keep native behavior
                        // (a real browser tab).
                        if (!IframeBridge.isLuCIUrl(href)) return;
                        e.preventDefault();
                        var embedUrl = IframeBridge.getEmbedUrl(href);
                        var targetIframe = findIframeForDoc(doc);
                        if (targetIframe) {
                            targetIframe.src = embedUrl;
                        } else if (doc.defaultView) {
                            doc.defaultView.location.href = embedUrl;
                        }
                        return;
                    }

                    // Plain link: let the browser navigate the iframe
                    // natively, but repair the href so the target page
                    // renders embedded (single round-trip, no reload).
                    if (href.charAt(0) === '#' || href.indexOf('javascript:') === 0) return;
                    // Plain anchors to unshowable targets: same escape path.
                    if (IframeBridge.topLevelTarget(href, doc)) {
                        e.preventDefault();
                        return;
                    }
                    if (IframeBridge.isLuCIUrl(href) || href.charAt(0) === '/') {
                        var fixed = IframeBridge.getEmbedUrl(href);
                        if (fixed !== href) a.setAttribute('href', fixed);
                    }
                    return;
                }

                // Tab menus: clicking the li body (outside the anchor
                // text) should switch tabs too — natively only the anchor
                // text is clickable. Matches both the desktop theme's own
                // sibling tabs (ul.tabs > li.tabmenu-item-*) and LuCI's
                // cbi tab menu (ul.cbi-tabmenu > li). Simulating a click
                // runs the page's own handler (e.g. cbi_t_switch) natively.
                var li = t.closest('ul.cbi-tabmenu > li') ||
                         t.closest('ul.tabs > li[class^="tabmenu-item-"]');
                if (!li) return;
                var tabA = li.querySelector('a[href]');
                if (tabA) tabA.click();
            }, false);
        },

        // Inject cbi-save interceptor. A cbi Save lands the delta on the
        // server, but the changes toast only appears on the shell's poll —
        // waiting up to 10s made "did my save register?" a real confusion.
        // Ping the shell right when the Save button is clicked so it
        // re-checks the uci-changes endpoint a moment later instead of
        // waiting for the next poll tick.
        // Note: LuCI 26 embed pages render NO <form> element (the buttons
        // live in a div.cbi-page-actions; the View saves via per-field ubus
        // uci RPCs, never a POST to the page URL), and cbi.js creates the
        // action buttons dynamically after load — so neither a form-submit
        // listener nor a direct button binding is reliable. Document-level
        // delegation catches the click whenever it lands.
        injectFormInterceptor: function(doc) {
            doc.addEventListener('click', function(e) {
                try {
                    var t = e.target;
                    if (!t || !t.closest) return;
                    if (!t.closest('button.cbi-button-save')) return;
                    window.parent.postMessage({
                        type: 'desktop-app-save',
                        submitType: 'save',
                        isUci: false
                    }, '*');
                } catch (err) {}
            }, true);
        },

        // Session-level auto-refresh state (user decision 2026-08-16): the
        // state is NOT persisted — every page load starts ON. Within the
        // page, _arOn tracks the CURRENT toggle state (updated by every
        // broadcast) so a NEWLY opened iframe inherits the user's in-page
        // choice instead of always starting ON (bugfix 0.1.0-133: "先关
        // autofresh 再开 app, 发现是 refresh 的").
        _arOn: true,

        // Broadcast auto-refresh on/off to all open iframes AND remember
        // it for iframes opened later (onIframeLoad → getAutoRefresh).
        // Called by taskbar toggle AND onIframeLoad (to apply initial state).
        broadcastAutoRefresh: function(on) {
            this._arOn = !!on;
            var iframes = document.querySelectorAll('iframe');
            for (var i = 0; i < iframes.length; i++) {
                try {
                    iframes[i].contentWindow.postMessage({type: 'set-auto-refresh', on: on}, '*');
                    var xhr = iframes[i].contentWindow.XHR;
                    if (xhr) {
                        if (on) { if (xhr.run) xhr.run(); }
                        else { if (xhr.halt) xhr.halt(); }
                    }
                } catch(e) {}
            }
        },

        // Broadcast theme change to all open iframes (called when theme settings saved).
        broadcastTheme: function(vals) {
            var msg = {type: 'theme-changed'};
            if (vals.app_dark_mode !== undefined) {
                msg.darkMode = vals.app_dark_mode === '1' || vals.app_dark_mode === true;
            }
            if (vals.app_primary_color) msg.primary = vals.app_primary_color;
            if (vals.app_primary_color_dark) msg.primaryDark = vals.app_primary_color_dark;

            var iframes = document.querySelectorAll('iframe');
            for (var i = 0; i < iframes.length; i++) {
                try {
                    iframes[i].contentWindow.postMessage(msg, '*');
                } catch(e) {}
            }
        },

        // Current in-page auto-refresh state — the toggle's live value,
        // NOT a persisted default (user decision 2026-08-16: state is not
        // kept across page loads; F5/re-login resets to ON via fresh JS).
        getAutoRefresh: function() {
            return this._arOn;
        },

        // Fit the ttyd terminal iframe to the .main-right viewport
        // remainder. The ttyd page ships the app iframe with inline
        // min-height:500px (1.1/ImmortalWrt: inside #view; 253/legacy
        // LuCI: directly in .main-right, ~380px) which never fills the
        // window — a large empty band below the shell input (user report
        // 2026-08-16). Sized via JS (not CSS :has()/flex — the embedded
        // Firefox is too old for :has(), and flex collapses the iframe).
        // No-op on regular pages. retries: new luci-app-ttyd (26.x)
        // injects the :7681 iframe from JS AFTER the page load event, so
        // the initial call finds nothing — a #view container marks the
        // page as ttyd, and we re-run until the iframe appears.
        fitTtydIframe: function(doc, retries) {
            try {
                var iframe = doc.querySelector('#view iframe');
                var view = iframe ? doc.querySelector('#view') : null;
                var mr = doc.querySelector('.main-right');
                if (!mr) return;
                if (!iframe) {
                    // Legacy ttyd (253): iframe sits directly in .main-right
                    // and points at the ttyd port (7681).
                    var cands = mr.querySelectorAll('iframe');
                    for (var i = 0; i < cands.length; i++) {
                        if ((cands[i].src || '').indexOf(':7681') !== -1) {
                            iframe = cands[i];
                            break;
                        }
                    }
                    if (!iframe) {
                        // Late-injected ttyd iframe (new luci-app-ttyd):
                        // retry while this is a ttyd page (#view present).
                        if (doc.querySelector('#view') && (retries || 0) < 6) {
                            var self = this;
                            setTimeout(function() {
                                self.fitTtydIframe(doc, (retries || 0) + 1);
                            }, 1000);
                        }
                        return;
                    }
                }
                var mrBottom = mr.getBoundingClientRect().bottom;
                var top = view ? view.getBoundingClientRect().top
                               : iframe.getBoundingClientRect().top;
                if (!(mrBottom > 0) || !(top >= 0)) return;
                var targetH = mrBottom - top - 4;
                if (targetH < 100) return;   // sanity: page not laid out yet
                iframe.style.height = targetH + 'px';
                iframe.style.minHeight = targetH + 'px';
            } catch (e) {}
        },

        // Handle all iframe setup when an iframe loads
        onIframeLoad: function(iframe, winId) {
            try {
                var doc = iframe.contentDocument || iframe.contentWindow.document;
                if (!doc) return;

                // Detect logout / session expiry
                var loc = iframe.contentWindow.location;
                if (loc && loc.pathname) {
                    var path = loc.pathname;
                    if (path === '/cgi-bin/luci/' || path === '/cgi-bin/luci' ||
                        path.indexOf('/admin/logout') !== -1) {
                        window.top.location.href = loc.href;
                        return;
                    }
                    // If page loaded as desktop shell (missing embed=1 after redirect),
                    // reload with embed=1. Only if shell DOM is actually present.
                    if (loc.href.indexOf('embed=1') === -1 && path.indexOf('/admin/') !== -1) {
                        if (doc.getElementById('desktop') || doc.getElementById('taskbar')) {
                            iframe.src = IframeBridge.getEmbedUrl(loc.href);
                            return;
                        }
                    }
                }

                try {
                    // global escape hatch: shell_mode=off means "skin only" -
                    // no structural injection anywhere, stock LuCI layout
                    var mode = 'auto';
                    try {
                        mode = (window.parent && window.parent.__DESKTOP_SHELL_MODE__) || 'auto';
                    } catch (eM) {}
                    if (String(mode).toLowerCase() === 'off') compatOf(doc).plain = true;
                    var path0 = '';
                    try { path0 = iframe.contentWindow.location.pathname; } catch (eL) {}
                    if (!isPlainDoc(doc) && path0 && isPinnedPlain(path0)) compatOf(doc).plain = true;
                } catch (eP) {}
                this.injectChromeHider(doc);
                this.injectAppCss(doc);
                this.injectLinkInterceptor(doc, winId);
                this.injectFormInterceptor(doc);
                this.injectFocusNotifier(doc, winId);
                this.injectWindowOpenOverride(iframe.contentWindow, doc);
                this.bindTaskbarAutohide(iframe);
                this.injectSwipeTabs(doc);
                this.wrapWideTables(doc);
                // the hider is only a win if the title bar actually got the
                // page's tabs; otherwise restore the page's own chrome
                (function(self) {
                    setTimeout(function() {
                        try {
                            if (isPlainDoc(doc)) return;
                            var lis = doc.querySelectorAll('ul.tabs > li, ul.cbi-tabmenu > li, ul.nav-tabs > li');
                            if (lis.length < 2) return;
                            var el = iframe;
                            var winEl = el && el.closest ? el.closest('.window') : null;
                            var strip = winEl ? winEl.querySelector('.titlebar-tabs') : null;
                            if (strip && strip.children.length === 0) {
                                noteFail(doc, 'chrome-mirror');
                                enforcePlain(doc);
                            }
                        } catch (e) {}
                    }, 900);
                })(this);
                this.markWideRows(doc);
                this.moveActionRows(doc);
                // dynamic tables (interfaces, zones) are rendered by cbi.js
                // after the load event; try again once they settled
                var self = this;
                [900, 2500].forEach(function(ms) {
                    setTimeout(function() { try { self.moveActionRows(doc); } catch (e) {} }, ms);
                });
                this.fixOverflowingLayouts(doc);
                enforcePlain(doc);
                // wm.js may hide the page's tab bar around the same tick;
                // re-assert plainness once it has settled
                setTimeout(function() { try { enforcePlain(doc); } catch (e) {} }, 500);
                // third-party views render their grids from JSON after load,
                // so re-run when the DOM settles and when it changes
                var self = this;
                setTimeout(function() { self.fixOverflowingLayouts(doc); }, 600);
                setTimeout(function() { self.fixOverflowingLayouts(doc); }, 2000);
                try {
                    if (!doc.__tbOverflowMo) {
                        doc.__tbOverflowMo = new MutationObserver(function() {
                            clearTimeout(doc.__tbOverflowT);
                            doc.__tbOverflowT = setTimeout(function() { self.fixOverflowingLayouts(doc); }, 400);
                        });
                        doc.__tbOverflowMo.observe(doc.body || doc.documentElement, { childList: true, subtree: true });
                    }
                } catch (e0) {}
                this.showTaskbar();
                // ttyd terminal: size the app iframe to fill the window
                // (user report 2026-08-16: empty band below the shell).
                this.fitTtydIframe(doc);

                // Apply current auto-refresh state to this iframe only
                var arOn = this.getAutoRefresh();
                this.broadcastAutoRefresh(arOn);

                // Keep the original app name from the menu as window title.
                // doc.title is the page's internal tab name which is less useful
                // on the taskbar than the app name set during WM.open().
            } catch (e) {
                console.warn('iframe-bridge: cannot access iframe content for ' + winId, e.message);
            }
        },

        // Notify parent when user clicks inside the iframe (for window focusing)
        injectFocusNotifier: function(doc, winId) {
            doc.addEventListener('mousedown', function() {
                WM.focus(winId);
            });
        },

        // Override window.open to prevent popups — redirect to same iframe
        // Third-party pages ship fixed-column grids (appfilter's .app-items
        // is repeat(4,1fr)); grid/flex tracks never shrink below min-content,
        // so the whole page gets wider than the phone. Mark every container
        // that overflows and let CSS turn it into auto-fill columns or a
        // wrapping row. Generic: no per-app selectors.
        fixOverflowingLayouts: function(doc) {
            return guarded(doc, 'layouts', function() {
                var vw = (doc.documentElement && doc.documentElement.clientWidth) || window.innerWidth;
                var all = doc.querySelectorAll('div, section, ul, ol, form, fieldset');
                var changed = 0, reverted = 0;
                for (var i = 0; i < all.length; i++) {
                    var el = all[i];
                    if (el.clientWidth === 0 || el.tagName === 'BODY') continue;
                    // compare against the viewport: a grid can push its whole
                    // ancestor chain wider, so "wider than my parent" never
                    // fires for the element that actually causes it
                    var before = el.getBoundingClientRect().width;
                    var wide = before > vw + 8;
                    var selfOver = el.scrollWidth > el.clientWidth + 8;
                    if (!wide && !selfOver) continue;
                    var cs = win_get(doc, el);
                    if (!cs) continue;
                    if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') continue;
                    var cls = null;
                    if (cs.display === 'grid' || cs.display === 'inline-grid') {
                        cls = ['tb-overflow-fix', 'tb-overflow-grid'];
                    } else if ((cs.display === 'flex' || cs.display === 'inline-flex') && selfOver &&
                               cs.flexWrap === 'nowrap') {
                        cls = ['tb-overflow-fix', 'tb-overflow-flex'];
                    }
                    if (!cls) continue;
                    el.classList.add(cls[0], cls[1]);
                    var after = el.getBoundingClientRect().width;
                    // no measurable gain -> undo, it was not the culprit
                    if (after > vw + 8 && after >= before - 4) {
                        el.classList.remove(cls[0], cls[1]);
                        reverted++;
                    } else {
                        changed++;
                    }
                }
                return { ok: changed > 0 || reverted === 0, changed: changed, reverted: reverted };
            });
        },

        // Rows whose control is a list/table (dynlist, file picker, embedded
        // table) read better with a short label column, like argon: the
        // controls start near the left edge instead of after the full label
        // column. Marked here, styled in mobile.css.
        // Tables with several action buttons per row (network interfaces,
        // firewall zones, ...) squeeze them into a narrow last column on a
        // phone. Move those buttons into their own full-width row below the
        // data (the row's cells stay untouched otherwise). Guarded like every
        // other injection: no-ops above the phone breakpoint and undoable.
        moveActionRows: function(doc) {
            var self = this;
            return guarded(doc, 'actions', function() {
                if ((window.innerWidth || 9999) > 767) return { ok: true, count: 0 };
                var rows = doc.querySelectorAll('table.cbi-section-table > tbody > tr.cbi-section-table-row, table.cbi-section-table tr.cbi-section-table-row');
                var moved = [];
                for (var i = 0; i < rows.length; i++) {
                    var tr = rows[i];
                    if (tr.classList.contains('tb-actions-row')) continue;
                    var cells = tr.children;
                    if (!cells.length) continue;
                    var last = cells[cells.length - 1];
                    if (!last || last.tagName !== 'TD') continue;
                    var btns = last.querySelectorAll('.cbi-button, button, input[type=submit], input[type=button]');
                    if (btns.length < 2) continue;
                    var span = 0;
                    for (var c = 0; c < cells.length; c++) span += (cells[c].colSpan || 1);
                    var nr = doc.createElement('tr');
                    nr.className = 'tb-actions-row';
                    var cell = doc.createElement('td');
                    cell.className = 'tb-actions-cell';
                    cell.colSpan = span;
                    // keep the td a real table cell; the flex lives on an
                    // inner wrapper, otherwise the cell shrink-wraps
                    var wrap = doc.createElement('div');
                    wrap.className = 'tb-actions-wrap';
                    for (var b = 0; b < btns.length; b++) wrap.appendChild(btns[b]);
                    cell.appendChild(wrap);
                    nr.appendChild(cell);
                    var prevDisplay = last.style.display;
                    last.style.display = 'none';
                    tr.parentNode.insertBefore(nr, tr.nextSibling);
                    moved.push({ row: nr, cell: cell, hidden: last, prev: prevDisplay, tr: tr });
                }
                return {
                    ok: true,
                    count: moved.length,
                    undo: function() {
                        for (var j = 0; j < moved.length; j++) {
                            var m = moved[j];
                            try {
                                m.hidden.style.display = m.prev;
                                var wrap = m.cell.querySelector('.tb-actions-wrap');
                                while (wrap && wrap.firstChild) m.hidden.appendChild(wrap.firstChild);
                                if (m.row.parentNode) m.row.parentNode.removeChild(m.row);
                            } catch (e) {}
                        }
                    }
                };
            });
        },

        markWideRows: function(doc) {
            try {
                var fields = doc.querySelectorAll('.cbi-value > .cbi-value-field');
                for (var i = 0; i < fields.length; i++) {
                    var f = fields[i];
                    if (f.querySelector('.cbi-dynlist, [data-dynlist], table, input[type=file], .cbi-input-file')) {
                        f.parentNode.classList.add('tb-wide-row');
                    }
                }
            } catch (e) {}
        },

        // Wide LuCI tables keep the form ~570px wide on a 390px phone, which
        // makes the whole page scroll sideways. Wrap every section table in
        // its own horizontal scroller so the table keeps its column widths
        // and the page stays viewport-sized. Runs for every page, no
        // per-app rules.
        wrapWideTables: function(doc) {
            return guarded(doc, 'tables', function() {
                var vw = (doc.documentElement && doc.documentElement.clientWidth) || window.innerWidth;
                var tables = doc.querySelectorAll('table.cbi-section-table');
                var wrapped = [];
                for (var i = 0; i < tables.length; i++) {
                    var t = tables[i];
                    var p = t.parentNode;
                    if (!p || (p.classList && p.classList.contains('cbi-table-scroll'))) continue;
                    // only tables that are really wider than the phone
                    if (t.getBoundingClientRect().width <= vw - 8) continue;
                    var box = doc.createElement('div');
                    box.className = 'cbi-table-scroll';
                    p.insertBefore(box, t);
                    box.appendChild(t);
                    wrapped.push({ box: box, t: t });
                }
                return {
                    ok: true,
                    count: wrapped.length,
                    undo: function() {
                        for (var j = 0; j < wrapped.length; j++) {
                            var w = wrapped[j];
                            try {
                                if (w.box.parentNode) {
                                    w.box.parentNode.insertBefore(w.t, w.box);
                                    w.box.parentNode.removeChild(w.box);
                                }
                            } catch (e) {}
                        }
                    }
                };
            });
        },

        // One place that puts the taskbar back on screen. Pages that cannot
        // scroll (terminal, ttyd, short forms) would otherwise stay hidden
        // forever once an earlier page hid it, because there is no upward
        // scroll left to trigger the reveal.
        showTaskbar: function() {
            var bar = document.getElementById('taskbar');
            if (bar) bar.classList.remove('tb-hidden');
            if (document.body) document.body.classList.remove('tb-hidden');
        },

        // (helper kept local so the module has no globals)
        // Mobile: horizontal swipe inside an app flips to the previous/next
        // page tab (the same bar the window title mirrors). Tuned against
        // accidental switches: 64px travel, the horizontal delta must beat
        // the vertical by 1.8x, and the switch only happens on release.
        // A gesture that STARTS inside a horizontally scrollable box belongs
        // to that box for its whole life (even at the left/right edge), so
        // panning a wide table or a traffic chart never flips the page.
        injectSwipeTabs: function(doc) {
            var self = this;
            return guarded(doc, 'swipe', function() {
                if (doc.__tbSwipeTabs) return { ok: true };
                self._injectSwipeTabs(doc);
                return { ok: true };
            });
        },

        _injectSwipeTabs: function(doc) {
            var win = doc && doc.defaultView;
            if (!win) return;
            var mobile = (window.__IS_MOBILE__ === true) ||
                !!(window.LuCIDesktop && LuCIDesktop.isMobile && LuCIDesktop.isMobile());
            if (!mobile || doc.__tbSwipeTabs) return;
            doc.__tbSwipeTabs = true;

            var SWIPE_MIN = 90;      // a deliberate drag
            var SWIPE_FLICK = 56;    // ...or a quick flick this long
            var FLICK_V = 0.5;       // px/ms needed for the flick path
            var RATIO = 2.0;
            var TAB_SEL = 'ul.tabs, ul.nav-tabs, ul.cbi-tabmenu';

            function linksOf(ul) {
                var out = [];
                for (var i = 0; i < ul.children.length; i++) {
                    var li = ul.children[i], a = li.querySelector && li.querySelector('a');
                    if (a && a.getAttribute('href')) out.push({li: li, a: a});
                }
                return out;
            }
            // NOTE: the title-bar mirror hides the page's own tab bar
            // (display:none), so "visible" cannot be a hard requirement.
            // The dispatcher bar (ul.tabs) is always preferred when present.
            function tabList() {
                var uls = doc.querySelectorAll(TAB_SEL);
                var dispatch = null, content = null;
                for (var i = 0; i < uls.length; i++) {
                    var ul = uls[i];
                    if (linksOf(ul).length < 2) continue;
                    if (ul.classList.contains('tabs') || ul.classList.contains('nav-tabs')) {
                        if (!dispatch) dispatch = ul;
                    } else if (!content) {
                        content = ul;
                    }
                }
                return dispatch || content;
            }
            function activeIndex(ul) {
                for (var i = 0; i < ul.children.length; i++) {
                    var li = ul.children[i];
                    if (li.classList.contains('active') || li.classList.contains('selected') ||
                        li.classList.contains('cbi-tab') ||
                        (li.querySelector && li.querySelector('a.active, a.selected'))) return i;
                }
                return -1;
            }
            // Page-level wrappers (LuCI's .main-right/.main-left, the content
            // column) are horizontally scrollable only because the page is a
            // few pixels wider than the viewport; they must not swallow the
            // gesture, or every swipe on passwall2-style pages would be dead.
            // Real widgets (tables, charts, fieldsets) still block.
            function isPageWrapper(el) {
                if (!el || el.nodeType !== 1) return false;
                if (el.id === 'maincontent' || el.tagName === 'MAIN') return true;
                var cl = el.classList;
                if (cl && (cl.contains('main-right') || cl.contains('main-left') ||
                           cl.contains('main'))) return true;
                try {
                    if (el.querySelector && el.querySelector('ul.tabs, ul.nav-tabs')) return true;
                } catch (e) {}
                return false;
            }
            function startsInScroller(node) {
                for (var n = node; n && n !== doc.body && n.nodeType === 1; n = n.parentNode) {
                    try {
                        var cs = win.getComputedStyle(n);
                        if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') &&
                            n.scrollWidth > n.clientWidth + 4 && !isPageWrapper(n)) return true;
                    } catch (e) {}
                }
                return false;
            }

            var sx = 0, sy = 0, st = 0, active = false, blocked = false;
            doc.addEventListener('touchstart', function(e) {
                if (!e.touches || e.touches.length !== 1) { active = false; return; }
                var t = e.target, tag = (t && t.tagName) || '';
                if (/^(INPUT|TEXTAREA|SELECT|OPTION)$/.test(tag) || (t && t.isContentEditable)) {
                    active = false; return;
                }
                sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
                blocked = startsInScroller(t || doc.body);
                active = !blocked;
            }, { passive: true });
            doc.addEventListener('touchmove', function(e) {
                if (!active) return;
                var t = e.touches && e.touches[0];
                if (!t) return;
                var dx = t.clientX - sx, dy = t.clientY - sy;
                // a vertical run cancels the gesture early: the user is reading
                if (Math.abs(dy) > 30 && Math.abs(dy) > Math.abs(dx)) active = false;
            }, { passive: true });
            doc.addEventListener('touchend', function(e) {
                if (!active) { active = false; return; }
                active = false;
                var t = e.changedTouches && e.changedTouches[0];
                if (!t) return;
                var dx = t.clientX - sx, dy = t.clientY - sy;
                var adx = Math.abs(dx);
                if (adx < Math.abs(dy) * RATIO) return;
                var dt = Math.max(1, Date.now() - st);
                var flick = (adx >= SWIPE_FLICK && (adx / dt) >= FLICK_V);
                if (adx < SWIPE_MIN && !flick) return;
                var ul = tabList();
                if (!ul) return;
                var idx = activeIndex(ul), links = linksOf(ul), n = links.length;
                if (idx < 0 || n < 2) return;
                var next = dx < 0 ? (idx + 1) % n : (idx - 1 + n) % n;
                try { links[next].a.click(); } catch (err) {}
            }, { passive: true });
            doc.addEventListener('touchcancel', function() { active = false; }, { passive: true });
        },

        // Mobile: hide the taskbar while the page scrolls down and bring it
        // back on an upward scroll (or at the top). The page scrolls an inner
        // box and element scroll events never reach an ancestor listener, so
        // drive it from the touch gesture: on touchstart remember the nearest
        // scrollable box and its offset, then compare on every touchmove.
        bindTaskbarAutohide: function(iframe) {
            var mobile = (window.__IS_MOBILE__ === true) ||
                !!(window.LuCIDesktop && LuCIDesktop.isMobile && LuCIDesktop.isMobile());
            if (!mobile) return;
            var bar = document.getElementById('taskbar');
            if (!bar) return;
            var win, doc;
            try { win = iframe.contentWindow; doc = iframe.contentDocument || (win && win.document); } catch (e) { return; }
            if (!win || !doc || doc.__tbAutohideBound) return;
            doc.__tbAutohideBound = true;
            // nothing to scroll here: never leave the bar hidden
            try {
                var de = doc.scrollingElement || doc.documentElement;
                if (!de || de.scrollHeight <= de.clientHeight + 8) {
                    this.showTaskbar();
                }
            } catch (e0) {}

            var hidden = false, lastToggle = 0;
            function setBar(next) {
                if (next === hidden) return;            // no-op keeps the slide from restarting
                var now = Date.now();
                if (now - lastToggle < 140) return;     // debounce fast reversals
                hidden = next;
                lastToggle = now;
                bar.classList.toggle('tb-hidden', next);
                if (document.body) document.body.classList.toggle('tb-hidden', next);
            }
            function scrollable(node) {
                for (var n = node; n && n !== doc.body && n.nodeType === 1; n = n.parentNode) {
                    try {
                        var cs = win.getComputedStyle(n);
                        if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') &&
                            n.scrollHeight > n.clientHeight + 4) return n;
                    } catch (e) {}
                }
                return doc.scrollingElement || doc.documentElement;
            }

            var el = null, lastTop = 0, acc = 0;
            // One accumulator for the finger AND for momentum scrolling.
            // Tiny deltas (rubber-band bounce at the end of a list, momentum
            // jitter) must not flip the bar: only a decisive run in one
            // direction does, which is what stopped the flashing at the
            // bottom of a fast scroll.
            function applyDelta(dy, y) {
                if (!dy || Math.abs(dy) < 2) return;
                if (y <= 4) { acc = 0; setBar(false); return; }
                var atBottom = el && (y + el.clientHeight >= el.scrollHeight - 2);
                acc += dy;
                if (acc > 36) { acc = 0; setBar(true); }
                else if (acc < (atBottom ? -64 : -36)) { acc = 0; setBar(false); }
            }
            doc.addEventListener('touchstart', function(e) {
                if (!e.touches || e.touches.length !== 1) { el = null; return; }
                el = scrollable(e.target || doc.body);
                lastTop = el ? (el.scrollTop || 0) : 0;
                acc = 0;
            }, { passive: true });
            doc.addEventListener('touchmove', function(e) {
                if (!el) return;
                var y = el.scrollTop || 0;
                applyDelta(y - lastTop, y);
                lastTop = y;
            }, { passive: true });
            doc.addEventListener('touchend', function() {
                if (!el || el.__tbScrollBound) return;
                el.__tbScrollBound = true;
                el.addEventListener('scroll', function() {
                    var y = el.scrollTop || 0;
                    applyDelta(y - lastTop, y);
                    lastTop = y;
                }, { passive: true });
            }, { passive: true });
        },

        injectWindowOpenOverride: function(win, doc) {
            try {
                var origOpen = win.open;
                win.open = function(url, target, features) {
                    if (!url || target === '_self' || target === '_parent' || target === '_top') {
                        return origOpen.call(win, url, target, features);
                    }
                    // Cross-origin pages that cannot render inside the
                    // frame (like https cert walls, and http targets of an
                    // https shell) go to a real top-level tab, and the
                    // shell toasts why.
                    if (IframeBridge.topLevelTarget(url, doc)) {
                        return null; // handled natively as a top-level tab
                    }
                    // Redirect popup/new-tab to same iframe
                    var embedUrl = IframeBridge.getEmbedUrl(url || 'about:blank');
                    var targetIframe = findIframeForDoc(doc);
                    if (targetIframe) targetIframe.src = embedUrl;
                    return null; // block the popup
                };
            } catch(e) {}
        },

        // An absolute http(s) page on another origin can often NOT be shown
        // inside the desktop frame:
        //   - https target: TLS error page, and frames have no "accept risk"
        //     path (the decision only exists at top level);
        //   - http target while the desktop runs on https: mixed content,
        //     silently blocked by the browser.
        // isBlockedInFrame() is the pure policy (motion for tests);
        // topLevelTarget() acts on it: open a real top-level tab and let the
        // shell toast why.
        isBlockedInFrame: function(url, parentOrigin, parentProto) {
            var u = String(url || '');
            var isHttp = u.indexOf('http://') === 0;
            var isHttps = u.indexOf('https://') === 0;
            if (!isHttp && !isHttps) return '';
            var hs = u.indexOf('://') + 3;
            var cut = u.indexOf('/', hs);
            if (u.slice(0, cut === -1 ? u.length : cut) === parentOrigin) return '';
            if (isHttps) return 'cert';
            return parentProto === 'https:' ? 'mixed' : '';
        },
        topLevelTarget: function(href, doc) {
            try {
                var loc = doc.defaultView.location;
                var reason = IframeBridge.isBlockedInFrame(href, loc.origin, loc.protocol);
                if (!reason) return false;
                window.open(href, '_blank', 'noopener');
                // Toast is best-effort: DESKTOP is the shell namespace (the
                // module var), its 'toast' handler maps msg/type/
                // duration onto TrayManager.notify. A toast failure must
                // never cancel the escape that already happened above.
                try {
                    if (DESKTOP.emit) {
                        DESKTOP.emit('toast', {
                            msg: _('This page cannot open inside the desktop window (untrusted https certificate or mixed content); it was opened in a new browser tab instead.'),
                            type: 'info',
                            duration: 9000
                        });
                    }
                } catch (te) {}
                return true;
            } catch (e) {
                return false;
            }
        },

        // Handle postMessage from iframe windows
        handleMessage: function(e) {
            var msg = e.data;
            if (!msg || typeof msg.type !== 'string') return;

            switch (msg.type) {
                case 'open-window':
                    if (msg.url) {
                        WM.open(msg.url, msg.title || '');
                    }
                    break;

                case 'set-title':
                    if (msg.id) {
                        WM.setTitle(msg.id, msg.title || '');
                    }
                    break;

                case 'iframe-loaded':
                    // iframe signaled it finished loading
                    // Could update title, but onIframeLoad handles that
                    break;

                case 'uci-changed':
                    DESKTOP.emit('uci-changed', { count: msg.count || 0 });
                    break;

                case 'embed-error':
                    /* Embed pages report uncaught errors as diagnostics
                     * (no in-page banner). Keep a shell-side copy so the
                     * desktop console can inspect them:
                     *   copy(JSON.stringify(window.__DESKTOP_EMBED_ERRORS__))
                     */
                    try {
                        var elog = window.__DESKTOP_EMBED_ERRORS__ =
                            window.__DESKTOP_EMBED_ERRORS__ || [];
                        var erec = msg.error || { message: String(msg.message || '') };
                        elog.push(erec);
                        if (elog.length > 50) elog.splice(0, elog.length - 50);
                        console.error('[desktop-embed]', erec.message || '',
                            erec.url || '', erec.line || 0);
                    } catch (err) {}
                    break;
            }
        },

        // Check if URL is a LuCI internal page
        isLuCIUrl: function(url) {
            if (!url) return false;
            // Hash-only links
            if (url.charAt(0) === '#') return false;
            // JavaScript pseudo-links
            if (url.indexOf('javascript:') === 0) return false;
            // External URLs (absolute with different protocol/host)
            if (url.indexOf('http://') === 0 || url.indexOf('https://') === 0) {
                // Same-origin check: if it starts with our origin, treat as internal
                // But we simplify: external http/https are never LuCI internal
                return false;
            }
            // Must be a LuCI path
            return url.indexOf('/cgi-bin/luci/') === 0 || url.indexOf('/admin/') === 0;
        },

        // Get embed URL — rebuild the query properly so embed=1 is always
        // a clean parameter. Substring checks fail on URLs whose query was
        // built from a REQUEST_URI that already carried '?embed=1'
        // (double-question-mark mangling, e.g. '?embed=1?tab.x=y' from app
        // templates) — those must be repaired, not passed through.
        getEmbedUrl: function(url) {
            if (!url) return url;
            // Only LuCI/relative paths get the embed param
            if (url.charAt(0) !== '/' && url.indexOf('http') !== 0) return url;
            var qi = url.indexOf('?');
            var path = qi === -1 ? url : url.substring(0, qi);
            var q = qi === -1 ? '' : url.substring(qi + 1);
            var kept = [];
            if (q) {
                var parts = q.split('&');
                for (var i = 0; i < parts.length; i++) {
                    var p = parts[i];
                    if (!p) continue;
                    var eq = p.indexOf('=');
                    var key = eq === -1 ? p : p.substring(0, eq);
                    if (key === 'embed') continue;       // drop existing embed
                    if (p.indexOf('?') !== -1) continue; // drop mangled leftovers
                    kept.push(p);
                }
            }
            return path + (kept.length ? '?' + kept.join('&') + '&embed=1' : '?embed=1');
        }
    };

    // Find the iframe element that contains a given document
    function findIframeForDoc(doc) {
        var iframes = document.querySelectorAll('iframe');
        for (var i = 0; i < iframes.length; i++) {
            try {
                if (iframes[i].contentDocument === doc) return iframes[i];
            } catch(e) {}
        }
        return null;
    }

    DESKTOP.register('iframe-bridge', IframeBridge);
    try { window.DESKTOP_PAGE_COMPAT = PAGE_COMPAT; } catch (e) {}
    window.IframeBridge = IframeBridge;
})();
