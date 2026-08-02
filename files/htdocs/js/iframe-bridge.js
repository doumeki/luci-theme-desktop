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

    var DESKTOP = window.LuCIDesktop;
    if (!DESKTOP) { console.error('iframe-bridge.js: LuCIDesktop namespace not found'); return; }

    var messageRegistered = false;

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

    var IframeBridge = {
        init: function() {
            if (!messageRegistered) {
                window.addEventListener('message', this.handleMessage.bind(this));
                messageRegistered = true;
            }
        },

        // Inject CSS to hide the iframe page's internal chrome
        injectChromeHider: function(doc) {
            // Prevent duplicate injection
            if (doc.querySelector('style#__desktop-chrome-hider')) return;

            // Use document.createElement (works for both Document and Element proxies)
            var style = document.createElement('style');
            style.id = '__desktop-chrome-hider';
            style.textContent = CHROME_HIDER_CSS;

            // doc.head works for Document; doc.querySelector('head') for Element proxies
            var head = doc.head || doc.querySelector('head');
            if (head) {
                head.appendChild(style);
            } else {
                // Fallback: append to the element itself
                doc.appendChild(style);
            }
        },

        // Inject click interceptor into iframe document
        injectLinkInterceptor: function(doc, winId, postMessageFn) {
            var sendMsg = postMessageFn || function(msg) {
                window.postMessage(msg, '*');
            };

            doc.addEventListener('click', function(e) {
                var t = e.target;
                if (!t || typeof t.closest !== 'function') return;
                var a = t.closest('a[href]');
                if (a) {
                    var href = a.getAttribute('href');
                    if (!href) return;

                    // Skip non-LuCI links
                    if (!IframeBridge.isLuCIUrl(href)) return;

                    // Block new-window/tab navigation, keep everything in-frame
                    e.preventDefault();
                    e.stopPropagation();
                    var embedUrl = IframeBridge.getEmbedUrl(href);
                    var targetIframe = findIframeForDoc(doc);
                    if (targetIframe) {
                        targetIframe.src = embedUrl;
                    } else if (doc.defaultView) {
                        // Fallback: navigate within the iframe document itself.
                        // Never swallow a LuCI tab link (li > a) just because the
                        // iframe lookup failed — that made tabs appear unclickable.
                        doc.defaultView.location.href = embedUrl;
                    }
                    return;
                }

                // Tab menus: clicking the li body (outside the anchor
                // text) should switch tabs too — natively only the anchor
                // text is clickable. Matches both the desktop theme's own
                // sibling tabs (ul.tabs > li.tabmenu-item-*) and LuCI's
                // cbi tab menu (ul.cbi-tabmenu > li).
                var li = t.closest('ul.cbi-tabmenu > li') ||
                         t.closest('ul.tabs > li[class^="tabmenu-item-"]');
                if (!li) return;
                var tabA = li.querySelector('a');
                if (!tabA) return;
                e.preventDefault();
                if (typeof tabA.onclick === 'function') {
                    var r = tabA.onclick.call(tabA, e);
                    // cbi_t_switch handles the tab body; only navigate
                    // when the handler did not take over
                    if (r !== false && tabA.href && IframeBridge.isLuCIUrl(tabA.getAttribute('href') || '')) {
                        var embedUrl2 = IframeBridge.getEmbedUrl(tabA.getAttribute('href'));
                        var targetIframe2 = findIframeForDoc(doc);
                        if (targetIframe2) targetIframe2.src = embedUrl2;
                        else if (doc.defaultView) doc.defaultView.location.href = embedUrl2;
                    }
                } else if (tabA.href) {
                    var embedUrl3 = IframeBridge.getEmbedUrl(tabA.getAttribute('href'));
                    var targetIframe3 = findIframeForDoc(doc);
                    if (targetIframe3) targetIframe3.src = embedUrl3;
                    else if (doc.defaultView) doc.defaultView.location.href = embedUrl3;
                }
            }, true);
        },

        // Inject form submit interceptor
        injectFormInterceptor: function(doc) {
            // Forms submit normally — onIframeLoad will ensure embed=1 on reload
        },

        // Broadcast auto-refresh on/off to all open iframes.
        // Called by taskbar toggle AND onIframeLoad (to apply initial state).
        broadcastAutoRefresh: function(on) {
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

        // Read current auto-refresh state from desktop-config
        getAutoRefresh: function() {
            try {
                var el = document.getElementById('desktop-config');
                if (el) {
                    var c = JSON.parse(el.textContent);
                    if (c.theme && c.theme.auto_refresh !== undefined) {
                        return c.theme.auto_refresh === '1' || c.theme.auto_refresh === true;
                    }
                }
            } catch(e) {}
            return true;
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

                this.injectChromeHider(doc);
                this.injectLinkInterceptor(doc, winId);
                this.injectFormInterceptor(doc);
                this.injectFocusNotifier(doc, winId);
                this.injectWindowOpenOverride(iframe.contentWindow, doc);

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
        injectWindowOpenOverride: function(win, doc) {
            try {
                var origOpen = win.open;
                win.open = function(url, target, features) {
                    if (!url || target === '_self' || target === '_parent' || target === '_top') {
                        return origOpen.call(win, url, target, features);
                    }
                    // Redirect popup/new-tab to same iframe
                    var embedUrl = IframeBridge.getEmbedUrl(url || 'about:blank');
                    var targetIframe = findIframeForDoc(doc);
                    if (targetIframe) targetIframe.src = embedUrl;
                    return null; // block the popup
                };
            } catch(e) {}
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

        // Get embed URL
        getEmbedUrl: function(url) {
            var result = url;
            if (result.indexOf('embed=1') === -1) {
                result += (result.indexOf('?') === -1 ? '?' : '&') + 'embed=1';
            }
            return result;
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
    window.IframeBridge = IframeBridge;
})();
