/* Desktop Theme - Desktop Icons + Pin Management */

(function() {
    'use strict';

    var DESKTOP = window.LuCIDesktop;
    if (!DESKTOP) { console.error('desktop.js: LuCIDesktop namespace not found'); return; }

    var pinnedItems = [];
    var hiddenIcons = [];

    // Default desktop shortcuts. Terminal's path differs per LuCI runtime:
    // LuCI 26 (ucode) serves ttyd under /admin/system/ttyd/ttyd; the Lua
    // track keeps the legacy /admin/system/terminal. The footer injects
    // window.__LUCI_RUNTIME__ = 'ucode'|'lua' AFTER this module loads, so
    // resolve lazily via runtimeTerminalUrl() (dev-branch unification).
    function runtimeTerminalUrl() {
        return (window.__LUCI_RUNTIME__ === 'ucode')
            ? '/cgi-bin/luci/admin/system/ttyd/ttyd'
            : '/cgi-bin/luci/admin/system/terminal';
    }
    var DEFAULT_SHORTCUTS = [
        { title: _('Status'), url: '/cgi-bin/luci/admin/status/overview' },
        { title: _('Terminal'), url: '/cgi-bin/luci/admin/system/ttyd/ttyd', _runtimePath: true },
        { title: _('System'), url: '/cgi-bin/luci/admin/system/system' },
        { title: _('Firewall'), url: '/cgi-bin/luci/admin/network/firewall' }
    ];
    // Runtime-dependent entries (Terminal) resolved at consume time — the
    // footer injects __LUCI_RUNTIME__ after this module loads.
    function effectiveDefaults() {
        return DEFAULT_SHORTCUTS.map(function(d) {
            return d._runtimePath ? { title: d.title, url: runtimeTerminalUrl() } : d;
        });
    }

    // ===== Config (all UCI-based, no localStorage) =====
    // Mobile and desktop keep SEPARATE pin/widget configs (mobile_pins etc.)
    function configSection(base) {
        return LuCIDesktop.isMobile() ? 'mobile_' + base : base;
    }
    function loadConfig() {
        try {
            var c = LuCIDesktop.getConfig();
            if (LuCIDesktop.isMobile()) {
                if (c.mobile_pins) pinnedItems = c.mobile_pins;
                if (c.mobile_hidden) hiddenIcons = c.mobile_hidden;
            } else {
                if (c.pins) pinnedItems = c.pins;
                if (c.hidden_icons) hiddenIcons = c.hidden_icons;
            }
        } catch(e) {}
    }

    function savePins() {
        LuCIDesktop.saveDesktopSection(configSection('pins'), pinnedItems);
    }

    function saveHidden() {
        // Update in-page config immediately (DOM only — backend POST below)
        try {
            if (LuCIDesktop.isMobile()) LuCIDesktop.setSectionLocal('mobile_hidden', hiddenIcons);
            else LuCIDesktop.setSectionLocal('hidden_icons', hiddenIcons);
        } catch(e) {}
        LuCIDesktop.saveDesktopSection(configSection('hidden'), hiddenIcons);
    }

    // ===== Desktop Module =====
    var Desktop = {
        init: function() {
            loadConfig();
            this.cleanGhostApps();
            this.renderShortcuts();
            this.bindEvents();
            // Default shortcuts (Status/Terminal/System/Firewall) are baked
            // into the theme, so cleanGhostApps never sees them. The
            // availability probe runs from shell.js boot() instead of here:
            // the Terminal URL is runtime-dependent (__LUCI_RUNTIME__ is
            // injected by the footer AFTER this module registers), so an
            // early probe here would resolve the wrong path and never hide
            // a missing ttyd on ucode (bugfix 2026-08-16, 1.1 ImmortalWrt).
        },

        // Build the set of URLs registered in the LuCI menu tree.
        menuUrls: function() {
            var data = window.LuCIMenuData;
            var urls = {};
            if (!data) return urls;
            data.forEach(function(cat) {
                if (cat.subs) {
                    cat.subs.forEach(function(sub) {
                        if (sub.href) urls[sub.href] = true;
                    });
                }
                if (cat.href) urls[cat.href] = true;
            });
            return urls;
        },

        // Default shortcuts get a live availability check. The menu tree is
        // the cheap prior (page registered + ACL granted); anything absent
        // from the tree gets a network probe as a fallback, because the
        // tree may be incomplete. Unavailable shortcuts are dropped from
        // the desktop (runtime only — never persisted into hiddenIcons,
        // which is the user's own Hide gesture).
        probeDefaultShortcuts: function() {
            var self = this;
            var menuUrls = this.menuUrls();
            if (this._unavailable) return;
            this._unavailable = {};

            effectiveDefaults().forEach(function(item) {
                if (menuUrls[item.url]) return;   // registered → available
                // Absent from the tree: probe for real. HEAD avoids
                // rendering the full page body.
                fetch(item.url, { method: 'HEAD', credentials: 'same-origin' })
                    .then(function(r) {
                        if (r.ok) return;
                        self._unavailable[item.url] = true;
                        console.log('[probe] hiding default shortcut 404: ' + item.url);
                        self.renderShortcuts();
                    })
                    .catch(function() {
                        self._unavailable[item.url] = true;
                        self.renderShortcuts();
                    });
            });
        },

        // Remove pins/hidden entries whose URL no longer exists in the menu tree.
        // Prevents "ghost icons" from uninstalled/deleted apps.
        cleanGhostApps: function() {
            var validUrls = this.menuUrls();
            if (Object.keys(validUrls).length === 0) {
                console.log('[ghost-clean] no menu data, skip');
                return;
            }

            // Clean pinned items (array of {url, title})
            var removedPins = [];
            var oldPinLen = pinnedItems.length;
            pinnedItems = pinnedItems.filter(function(p) {
                if (!validUrls[p.url]) {
                    removedPins.push(p.url);
                    console.log('[ghost-clean] pin ghost: ' + p.url + ' title="' + p.title + '"');
                    return false;
                }
                return true;
            });
            if (removedPins.length > 0) {
                console.log('[ghost-clean] removed ' + removedPins.length + ' pins: ' + removedPins.join(', '));
                savePins();
            }

            // Clean hidden icons (array of URL strings)
            var removedHidden = [];
            var oldHiddenLen = hiddenIcons.length;
            hiddenIcons = hiddenIcons.filter(function(h) {
                if (!validUrls[h]) {
                    removedHidden.push(h);
                    console.log('[ghost-clean] hidden ghost: ' + h);
                    return false;
                }
                return true;
            });
            if (removedHidden.length > 0) {
                console.log('[ghost-clean] removed ' + removedHidden.length + ' hidden: ' + removedHidden.join(', '));
                saveHidden();
            }

            if (removedPins.length === 0 && removedHidden.length === 0) {
                console.log('[ghost-clean] all clean, no ghosts (checked ' + oldPinLen + ' pins + ' + oldHiddenLen + ' hidden)');
            }
        },

        pinItem: function(url, title) {
            for (var i = 0; i < pinnedItems.length; i++) {
                if (pinnedItems[i].url === url) { pinnedItems[i].title = title; savePins(); this.renderShortcuts(); return; }
            }
            pinnedItems.push({url: url, title: title});
            savePins();
            this.renderShortcuts();
        },

        unpinItem: function(url) {
            pinnedItems = pinnedItems.filter(function(p) { return p.url !== url; });
            savePins();
            this.renderShortcuts();
        },

        renderShortcuts: function() {
            var container = document.getElementById('desktop-icons');
            if (!container) return;

            // Filter default shortcuts whose availability probe failed
            // (e.g. Terminal when luci-app-ttyd is not installed).
            var defaults = effectiveDefaults().filter(function(d) {
                return !(this._unavailable || {})[d.url];
            }, this);

            var all = defaults.concat(pinnedItems.map(function(p, i) {
                return { title: p.title, url: p.url, pinned: true, pinIndex: i };
            }));

            // Grid layout: columns, auto-arranged top-to-bottom
            var COLS = 4;
            var CELL_W = 96;
            var CELL_H = 90;
            var MARGIN_LEFT = 16;
            var MARGIN_TOP = 16;

            var html = '';
            // Filter out hidden icons
            var visible = all.filter(function(item) { return hiddenIcons.indexOf(item.url) === -1; });

            visible.forEach(function(item, i) {
                var col = i % COLS;
                var row = Math.floor(i / COLS);
                var left = MARGIN_LEFT + col * CELL_W;
                var top = MARGIN_TOP + row * CELL_H;
                var label = item.title.length > 10 ? item.title.substring(0, 9) + '..' : item.title;

                html += '<div class="desktop-icon" data-url="' + esc(item.url) + '"';
                html += ' style="left:' + left + 'px;top:' + top + 'px" title="' + esc(item.title) + '">';
                html += '<div class="desktop-icon-img">';
                html += '<svg width="40" height="40" viewBox="0 0 40 40">';
                html += '<rect width="40" height="40" rx="6" fill="' + (item.pinned ? 'rgba(74,144,217,0.2)' : 'rgba(255,255,255,0.1)') + '"/>';
                html += '<text x="20" y="26" text-anchor="middle" style="fill:var(--icon-text,currentColor)" font-size="18">' + esc(item.title.charAt(0)) + '</text>';
                html += '</svg></div>';
                html += '<div class="desktop-icon-label">' + esc(label) + '</div></div>';
            });
            container.innerHTML = html;
        },

        bindEvents: function() {
            var container = document.getElementById('desktop-icons');
            if (!container) return;
            var self = this;

            container.addEventListener('dblclick', function(e) {
                if (LuCIDesktop.isMobile()) return;   // mobile: single tap opens
                var icon = e.target.closest('.desktop-icon');
                if (!icon) return;
                WM.open(icon.getAttribute('data-url'), icon.getAttribute('title') || '');
            });

            // Mobile: single tap opens (desktop keeps double-click)
            container.addEventListener('click', function(e) {
                if (!LuCIDesktop.isMobile()) return;
                var icon = e.target.closest('.desktop-icon');
                if (!icon) return;
                WM.open(icon.getAttribute('data-url'), icon.getAttribute('title') || '');
            });

            container.addEventListener('click', function(e) {
                var icon = e.target.closest('.desktop-icon');
                if (!icon) return;
                document.querySelectorAll('.desktop-icon.selected').forEach(function(el) { el.classList.remove('selected'); });
                icon.classList.add('selected');
            });

            // Right-click: menu for all icons
            container.addEventListener('contextmenu', function(e) {
                var icon = e.target.closest('.desktop-icon');
                if (!icon) return;
                e.preventDefault();
                e.stopPropagation();
                var url = icon.getAttribute('data-url');
                var title = icon.getAttribute('title') || '';
                // Check if pinned
                var pinned = null;
                for (var i = 0; i < pinnedItems.length; i++) {
                    if (pinnedItems[i].url === url) { pinned = pinnedItems[i]; break; }
                }
                if (pinned) {
                    self._showIconMenu(e.clientX, e.clientY, pinned);
                } else {
                    self._showDefaultIconMenu(e.clientX, e.clientY, url, title, icon);
                }
            });

            // Desktop right-click
            var desktopEl = document.getElementById('desktop');
            if (desktopEl) {
                desktopEl.addEventListener('contextmenu', function(e) {
                    e.preventDefault();
                    self._showDesktopMenu(e.clientX, e.clientY);
                });
            }

            document.addEventListener('click', function(e) {
                if (!e.target.closest('#desktop-context-menu, #icon-context-menu'))
                    document.querySelectorAll('#desktop-context-menu, #icon-context-menu').forEach(function(m) { m.remove(); });
            });
        },

        _showDefaultIconMenu: function(x, y, url, title, iconEl) {
            var m = _makeMenu(x, y);
            m.id = 'icon-context-menu';
            m.innerHTML =
                '<div class="context-item" data-act="open">' + _('Open') + '</div>' +
                '<div class="context-item" data-act="hide">' + _('Hide') + '</div>';
            m.addEventListener('click', function(e) {
                var act = e.target.closest('.context-item');
                if (!act) return;
                if (act.getAttribute('data-act') === 'open') {
                    WM.open(url, title);
                } else if (act.getAttribute('data-act') === 'hide') {
                    if (confirm(_('Hide this icon?'))) {
                        iconEl.style.display = 'none';
                        hiddenIcons.push(url);
                        saveHidden();
                    }
                }
                m.remove();
            });
        },

        _showIconMenu: function(x, y, pinned) {
            var m = _makeMenu(x, y);
            m.id = 'icon-context-menu';
            m.innerHTML =
                '<div class="context-item" data-act="open">' + _('Open') + '</div>' +
                '<div class="context-item" data-act="rename">' + _('Rename') + '</div>' +
                '<div class="context-separator"></div>' +
                '<div class="context-item" data-act="unpin">' + _('Unpin') + '</div>';
            m.addEventListener('click', function(e) {
                var act = e.target.closest('.context-item');
                if (!act) return;
                var a = act.getAttribute('data-act');
                if (a === 'open') {
                    WM.open(pinned.url, pinned.title);
                } else if (a === 'rename') {
                    var name = prompt(_('New name:'), pinned.title);
                    if (name && name.trim()) { pinned.title = name.trim(); savePins(); Desktop.renderShortcuts(); }
                } else if (a === 'unpin') {
                    Desktop.unpinItem(pinned.url);
                }
                m.remove();
            });
        },

        _showDesktopMenu: function(x, y) {
            var m = _makeMenu(x, y);
            m.id = 'desktop-context-menu';
            m.innerHTML =
                '<div class="context-item" data-act="theme">' + _('Theme') + '</div>' +
                '<div class="context-item" data-act="widgets">' + _('Widgets') + '</div>' +
                '<div class="context-separator"></div>' +
                '<div class="context-item" data-act="refresh">' + _('Refresh') + '</div>';
            m.addEventListener('click', function(e) {
                var act = e.target.closest('.context-item');
                if (!act) return;
                var a = act.getAttribute('data-act');
                if (a === 'theme') window.ThemeSettings ? ThemeSettings.open() : alert(_('Theme settings loading...'));
                else if (a === 'widgets') WidgetManager.openSettings();
                else if (a === 'refresh') {
                    Object.keys(DESKTOP.windows).forEach(function(id) {
                        var w = DESKTOP.windows[id];
                        var iframe = w.el && w.el.querySelector('iframe');
                        if (iframe) iframe.src = iframe.src;
                    });
                }
                m.remove();
            });
        }
    };

    function _makeMenu(x, y) {
        document.querySelectorAll('#desktop-context-menu, #icon-context-menu').forEach(function(m) { m.remove(); });
        var menu = document.createElement('div');
        menu.className = 'context-menu';
        menu.style.cssText = 'position:fixed;left:' + x + 'px;top:' + y + 'px;';
        document.body.appendChild(menu);
        // Clamp inside the viewport — long-press near the right/bottom
        // edge must not push the menu off-screen
        var r = menu.getBoundingClientRect();
        if (r.right > window.innerWidth) {
            menu.style.left = Math.max(4, window.innerWidth - r.width - 4) + 'px';
        }
        if (r.bottom > window.innerHeight) {
            menu.style.top = Math.max(4, window.innerHeight - r.height - 4) + 'px';
        }
        return menu;
    }

    function esc(s) {
        var d = document.createElement('div');
        d.textContent = s;
        return d.innerHTML;
    }

    DESKTOP.register('desktop', Desktop);
    window.Desktop = Desktop;
})();
