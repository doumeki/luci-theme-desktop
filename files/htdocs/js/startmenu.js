/* Desktop Theme - Start Menu
 *
 * Two-panel start menu rendered from LuCIMenuData (JSON set by header.htm).
 * Category list on left, sub-items on right. Search/filter at top.
 *
 * Depends on: shell.js, wm.js
 */
(function() {
    'use strict';

    var DESKTOP = window.LuCIDesktop;
    if (!DESKTOP) { console.error('startmenu.js: LuCIDesktop namespace not found'); return; }

    var visible = false;

    // SINGLE SOURCE OF TRUTH for start menu category icons: slug -> argon
    // glyph + color. To add or adjust a category icon, edit THIS table only.
    // catIconHTML() copies the two values onto the icon node as data-glyph +
    // an inline color, and startmenu.css draws every one of them with a
    // single generic rule (`.menu-cat-icon[data-glyph]::before`). There is no
    // parallel CSS list to keep in sync any more.
    //
    // The glyph codes/colors mirror the 12 legacy [data-title=...] rules in
    // cascade.css (kept there unchanged for the classic LuCI sidebar). The
    // font is files/htdocs/fonts/argon.*, shipped with the theme; a codepoint
    // is usable exactly when cascade.css has a `content:` value for it.
    // Slugs the font has no glyph for stay OUT of this table and fall back to
    // emoji/first letter (see catFallback) — nothing to do for those.
    // Real slugs measured on both test routers: status/system/services/nas/
    // control/vpn/network/nlbw. The other entries cover common installs.
    var CAT_ICONS = {
        status:     { g: '\ue906', c: 'var(--primary, var(--accent-color, #5e72e4))' },
        system:     { g: '\ue90a', c: '#fb6340' },
        services:   { g: '\ue909', c: '#11cdef' },
        nas:        { g: '\ue90c', c: '#f3a4b5' },
        vpn:        { g: '\ue90b', c: '#aaad03' },
        network:    { g: '\ue908', c: '#8965e0' },
        nlbw:       { g: '\ue90d', c: '#2dce89' },   // Argon's Bandwidth_Monitor
        docker:     { g: '\ue911', c: '#6699ff' },
        statistics: { g: '\ue913', c: '#5603ad' },
        stats:      { g: '\ue913', c: '#5603ad' },
        control:    { g: '\ue912', c: 'var(--primary, var(--accent-color, #5e72e4))' },
        asterisk:   { g: '\ue914', c: '#fb6340' },
        logout:     { g: '\ue907', c: '#adb5bd' }
    };

    function catIcon(id) {
        return (id && Object.prototype.hasOwnProperty.call(CAT_ICONS, id))
            ? CAT_ICONS[id] : null;
    }

    // Fallback for a category the icon font cannot draw: the emoji the shared
    // LuCI url->icon table maps the first sub-item to (same table the desktop
    // shortcuts use), else the title's first letter. Never leaves the icon
    // slot empty.
    function catFallback(cat) {
        var sub = cat.subs && cat.subs.length ? cat.subs[0] : null;
        var href = (sub && sub.href) || cat.href || '';
        var cfg = DESKTOP.IconConfig;
        var icon = (href && cfg && typeof cfg.matchUrl === 'function')
            ? cfg.matchUrl(href) : null;
        if (icon && icon.emoji) return icon.emoji;
        return (cat.title || '').charAt(0) || '?';
    }

    function catIconHTML(cat) {
        var id = cat && cat.id ? String(cat.id) : '';
        var ic = catIcon(id);
        if (ic) {
            // Glyph + color ride on the node (data-glyph / inline color) and
            // startmenu.css renders them via one generic ::before rule.
            return '<span class="menu-cat-icon" aria-hidden="true" data-glyph="' +
                escapeHTML(ic.g) + '" style="color:' + escapeHTML(ic.c) + '"></span>';
        }
        return '<span class="menu-cat-icon menu-cat-icon-fallback" aria-hidden="true">' +
            escapeHTML(catFallback(cat)) + '</span>';
    }

    var StartMenu = {
        // Mobile swipe focus: 'categories' (vertical swipe changes category)
        // or 'apps' (vertical swipe moves the highlighted app row). The two-
        // column layout itself is unchanged.
        _focus: 'categories',
        _activeCategory: null,
        _selectedApp: {},
        _suppressTapUntil: 0,
        _calib: null,        // fitted thumb curve (localStorage)
        _showCurve: false,   // draw the saved curve on the start menu
        _debugGestures: false,
        _gestureLog: [],
        _gestureSeq: 0,

        init: function() {
            // Calibration was removed from the theme: always use the default
            // straight-vertical gesture model (no localStorage profile).
            this._calib = null;
            this.render();
            this.bindEvents();
        },

        render: function() {
            var menuEl = document.getElementById('start-menu');
            if (!menuEl) return;

            // Try to read menu data from multiple sources
            var data = window.LuCIMenuData;
            if (!data || !data.length) {
                // Fallback: parse JSON from <script id="menu-data"> tag
                var scriptEl = document.getElementById('menu-data');
                if (scriptEl && scriptEl.textContent) {
                    try {
                        data = JSON.parse(scriptEl.textContent);
                        window.LuCIMenuData = data;
                    } catch(e) {
                        console.warn('startmenu: failed to parse menu-data script tag');
                    }
                }
            }
            if (!data || !data.length) {
                menuEl.innerHTML = '<div class="menu-empty">' + _('No menu items') + '</div>';
                return;
            }

            var html = '<div class="menu-search"><input type="text" placeholder="' + _('Search...') + '" id="menu-search-input"></div>';
            html += '<div class="menu-panels">';

            // Left panel: categories
            html += '<div class="menu-categories">';
            data.forEach(function(cat, i) {
                html += '<div class="menu-category-item' + (i === 0 ? ' active' : '') + '" data-category="' + escapeHTML(cat.id || '') + '">';
                html += catIconHTML(cat);
                html += escapeHTML(cat.title);
                html += '</div>';
            });
            html += '</div>';

            // Right panel: sub-items for each category
            html += '<div class="menu-items">';
            data.forEach(function(cat, catIdx) {
                html += '<div class="menu-category" data-category="' + cat.id + '"';
                if (catIdx > 0) html += ' style="display:none"';
                html += '>';

                if (cat.subs && cat.subs.length) {
                    cat.subs.forEach(function(sub) {
                        if (!sub.title) return;
                        html += '<div class="menu-item" data-href="' + escapeHTML(sub.href || '') + '"';
                        html += ' data-title="' + escapeHTML(sub.title) + '">';
                        html += escapeHTML(sub.title);
                        html += '</div>';
                    });
                } else if (cat.href) {
                    // Category is a direct link (no subs)
                    html += '<div class="menu-item" data-href="' + escapeHTML(cat.href) + '"';
                    html += ' data-title="' + escapeHTML(cat.title) + '" data-category="' + cat.id + '">';
                    html += escapeHTML(cat.title);
                    html += '</div>';
                }

                html += '</div>';
            });
            html += '</div></div>'; // close menu-panels

            // About / version footer + logout. The version is fetched from
            // a static file (no template involvement) when not yet known.
            if (!window.__DESKTOP_THEME_VERSION__) {
                try {
                    fetch('/luci-static/desktop/version.txt?v=' + Date.now()).then(function(r) { return r.text(); }).then(function(t) {
                        window.__DESKTOP_THEME_VERSION__ = (t || '').trim() || '?.?.?';
                        var f = menuEl.querySelector('.menu-footer-ver');
                        if (f) f.textContent = _('Desktop Theme v') + window.__DESKTOP_THEME_VERSION__;
                    }).catch(function() {});
                } catch(e) {}
            }
            var ver = window.__DESKTOP_THEME_VERSION__ || '?.?.?';
            html += '<div class="menu-footer">' +
                '<span class="menu-footer-ver">' + _('Desktop Theme v') + ver + '</span>' +
                '<a class="menu-footer-git" href="https://github.com/doumeki/luci-theme-desktop" target="_blank" rel="noopener" title="GitHub">' +
                '<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>' + // secret-scan-allow: ipv4 — GitHub logo SVG path data
                '<span>GitHub</span></a>' +
                '<button class="menu-logout-btn" title="' + _('Logout') + '">' + _('Exit') + '</button>' +
                '</div>';

            menuEl.innerHTML = html;
            this._afterRender();
        },

        // Vertical drag → previous/next category (48px per step). Wraps
        // around: past the last category continues at the first, and past
        // the first continues at the last (user request 2026-11-24).
        _swipeCategory: function(step) {
            var menuEl = document.getElementById('start-menu');
            if (!menuEl) return false;
            var cats = menuEl.querySelectorAll('.menu-category-item');
            if (cats.length < 2) return false;
            var idx = -1;
            for (var i = 0; i < cats.length; i++) {
                if (cats[i].classList.contains('active')) { idx = i; break; }
            }
            if (idx === -1) idx = 0;
            var n = cats.length;
            var next = ((idx + step) % n + n) % n;
            this.showCategory(cats[next].getAttribute('data-category'));
            // Scroll only the category column: scrollIntoView would also
            // scroll the overflow:hidden menu box horizontally.
            this._scrollPaneTo(menuEl.querySelector('.menu-categories'), cats[next]);
            return true;
        },

        // ===== Mobile swipe focus =====
        // The two-column layout is untouched. A right swipe moves the vertical
        // swipe target into the app list (highlighting its current row); a
        // left swipe moves it back to the categories. A tap on the app
        // column's blank area opens the highlighted app.
        _isMobile: function() {
            return !!(window.LuCIDesktop && LuCIDesktop.isMobile && LuCIDesktop.isMobile());
        },

        _menuEl: function() {
            return document.getElementById('start-menu');
        },

        _menuWidth: function() {
            var m = this._menuEl();
            return (m && m.clientWidth) || window.innerWidth || 320;
        },

        _activePanel: function(catId) {
            var menuEl = this._menuEl();
            if (!menuEl || !catId) return null;
            var panels = menuEl.querySelectorAll('.menu-category');
            for (var i = 0; i < panels.length; i++) {
                if (panels[i].getAttribute('data-category') === catId) return panels[i];
            }
            return null;
        },

        _visibleItems: function(catId) {
            var panel = this._activePanel(catId);
            if (!panel) return [];
            return Array.prototype.filter.call(panel.querySelectorAll('.menu-item'), function(el) {
                return el.style.display !== 'none';
            });
        },

        _itemKey: function(item) {
            return (item.getAttribute('data-href') || item.getAttribute('data-title') || '').trim();
        },

        _setFocus: function(focus) {
            var menuEl = this._menuEl();
            if (!menuEl) return;
            if (!this._isMobile()) {
                this._focus = 'categories';
                menuEl.classList.remove('focus-apps');
                menuEl.classList.remove('focus-categories');
                this._clearAppSelection();
                return;
            }
            var from = this._focus;
            this._focus = (focus === 'apps') ? 'apps' : 'categories';
            menuEl.classList.toggle('focus-apps', this._focus === 'apps');
            menuEl.classList.toggle('focus-categories', this._focus === 'categories');
            if (this._focus === 'apps') this._syncAppSelection(this._activeCategory);
            else this._clearAppSelection();
            if (from !== this._focus) {
                this._logGesture({ ev: 'focus', from: from, to: this._focus });
            }
        },

        _clearAppSelection: function() {
            var menuEl = this._menuEl();
            if (!menuEl) return;
            menuEl.querySelectorAll('.menu-item.selected').forEach(function(el) {
                el.classList.remove('selected');
                el.setAttribute('aria-selected', 'false');
            });
        },

        // Highlight the remembered row (or the first one) of the current
        // category — only while the app column owns the swipe focus.
        _syncAppSelection: function(catId) {
            var menuEl = this._menuEl();
            if (!menuEl) return;
            this._clearAppSelection();
            if (!this._isMobile() || this._focus !== 'apps') return;
            var items = this._visibleItems(catId);
            if (!items.length) return;
            var want = this._selectedApp[catId];
            var idx = 0;
            if (want) {
                for (var i = 0; i < items.length; i++) {
                    if (this._itemKey(items[i]) === want) { idx = i; break; }
                }
            }
            this._selectItem(items[idx], catId);
        },

        _selectItem: function(item, catId) {
            var menuEl = this._menuEl();
            if (!menuEl || !item) return;
            this._clearAppSelection();
            item.classList.add('selected');
            item.setAttribute('aria-selected', 'true');
            this._selectedApp[catId || this._activeCategory] = this._itemKey(item);
            this._scrollPaneTo(menuEl.querySelector('.menu-items'), item);
        },

        _moveAppSelection: function(step) {
            if (!step) return false;
            var items = this._visibleItems(this._activeCategory);
            if (!items.length) return false;
            var idx = -1;
            for (var i = 0; i < items.length; i++) {
                if (items[i].classList.contains('selected')) { idx = i; break; }
            }
            if (idx < 0) idx = 0;
            var n = items.length;
            // Wrap around so a long swipe cycles through the list.
            var next = ((idx + step) % n + n) % n;
            if (next === idx) return false;
            this._selectItem(items[next]);
            return true;
        },

        // Tap on the app column's blank area = open the highlighted row.
        _confirmSelection: function() {
            if (!this._isMobile() || this._focus !== 'apps') return false;
            var items = this._visibleItems(this._activeCategory);
            var sel = null;
            for (var i = 0; i < items.length; i++) {
                if (items[i].classList.contains('selected')) { sel = items[i]; break; }
            }
            if (!sel) return false;
            var href = sel.getAttribute('data-href');
            if (!href) return false;
            WM.open(href, sel.getAttribute('data-title') || '');
            this.hide();
            return true;
        },

        _afterRender: function() {
            var menuEl = this._menuEl();
            if (!menuEl) return;
            var first = menuEl.querySelector('.menu-category-item');
            var active = this._activeCategory;
            var found = false;
            if (active) {
                menuEl.querySelectorAll('.menu-category-item').forEach(function(el) {
                    if (el.getAttribute('data-category') === active) found = true;
                });
            }
            if (!found) this._activeCategory = first ? first.getAttribute('data-category') : null;
            this._setFocus('categories');
            if (this._activeCategory) this.showCategory(this._activeCategory);
            this._updateCurveOverlay();
        },

        // Keep an item visible inside its own column. scrollIntoView cannot be
        // used: it also scrolls the overflow:hidden menu box sideways (the
        // 200% app/category panes used to shift the whole menu).
        _scrollPaneTo: function(pane, item, headH) {
            if (!pane || !item) return;
            var pr = pane.getBoundingClientRect();
            var ir = item.getBoundingClientRect();
            var top = pr.top + (headH || 0);
            if (ir.top < top) pane.scrollTop -= (top - ir.top) + 4;
            else if (ir.bottom > pr.bottom) pane.scrollTop += (ir.bottom - pr.bottom) + 4;
        },

        // ===== Thumb-curve calibration =====
        // On-menu calibration: fit the local slope k(u) = k0 + k1*u from the
        // up/down round trip. Only the vertical motion is calibrated;
        // left/right keeps the fixed thresholds. Stored in localStorage only.
        _loadCalibration: function() {
            try {
                var s = localStorage.getItem('luci-desktop-gesture-calib');
                var c = s ? JSON.parse(s) : null;
                // v5 stores the slope-by-height profile (k0/k1); v4 and older
                // store dx = a*dy + b*dy² and are kept as a fallback until the
                // user recalibrates on the menu.
                this._calib = (c && (typeof c.k0 === 'number' || typeof c.a === 'number')) ? c : null;
            } catch (e) { this._calib = null; }
        },

        _saveCalibration: function(c) {
            this._calib = c;
            try { localStorage.setItem('luci-desktop-gesture-calib', JSON.stringify(c)); } catch (e) {}
            this._updateCurveOverlay();
        },

        _resetCalibration: function() {
            this._calib = null;
            try { localStorage.removeItem('luci-desktop-gesture-calib'); } catch (e) {}
            this._updateCurveOverlay();
        },

        _loadGestureDebug: function() {
            try {
                // Default on: the user asked for the curve on the desktop;
                // unchecking it stores '0' and is remembered.
                this._showCurve = localStorage.getItem('luci-desktop-gesture-show-curve') !== '0';
            } catch (e) { this._showCurve = true; }
        },

        _logGesture: function(rec) {
            if (!this._debugGestures) return;
            rec.t = Date.now();
            this._gestureLog.push(rec);
            if (this._gestureLog.length > 600) this._gestureLog.splice(0, 200);
        },

        // Diagnostic: draw the fitted curve (and the local horizontal ticks)
        // over the start menu, with a one-line readout of the last gesture.
        // Enabled from the calibration sheet; pointer-events stay off so the
        // menu keeps working normally.
        _updateCurveOverlay: function() {
            if (this._calibMode) return;
            var menuEl = this._menuEl();
            if (!menuEl) return;
            var old = menuEl.querySelector('.menu-curve-overlay');
            if (old) old.remove();
            if (!this._showCurve || !this._calib) return;

            var w = menuEl.clientWidth, h = menuEl.clientHeight;
            if (!w || !h) return;
            var box = document.createElement('div');
            box.className = 'menu-curve-overlay';
            box.innerHTML = '<canvas></canvas>';
            menuEl.appendChild(box);

            var canvas = box.querySelector('canvas');
            var dpr = window.devicePixelRatio || 1;
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
            var ctx = canvas.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);

            var c = this._calib;
            var ref = c.ref || {};

            if (typeof c.k0 === 'number') {
                // Slope-by-height profile: integrate k(u) from the recorded
                // bottom anchor. u=0 is the menu bottom, u=1 the top.
                var sx = (typeof ref.ox === 'number' ? ref.ox : 0.5) * w;
                var u0 = (typeof ref.u0 === 'number' ? ref.u0 : 0);
                var u1 = (typeof ref.u1 === 'number' ? ref.u1 : 1);
                if (u1 < u0) { var tmp = u0; u0 = u1; u1 = tmp; }
                var y0 = (1 - u0) * h, y1 = (1 - u1) * h;

                ctx.strokeStyle = 'rgba(255,255,255,0.22)';
                ctx.setLineDash([4, 4]);
                ctx.beginPath(); ctx.moveTo(sx, y0); ctx.lineTo(sx, y1); ctx.stroke();
                ctx.setLineDash([]);

                ctx.strokeStyle = 'rgba(90,200,255,0.95)';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(sx, y0);
                var steps = 80, du = (u1 - u0) / steps;
                var x = sx;
                for (var i = 1; i <= steps; i++) {
                    var um = u0 + du * (i - 0.5);
                    x -= this._curveSlope(um) * du * h;
                    ctx.lineTo(x, h * (1 - (u0 + du * i)));
                }
                ctx.stroke();

                ctx.strokeStyle = 'rgba(255,190,120,0.9)';
                ctx.lineWidth = 1;
                var tx = sx;
                for (var j = 1; j <= steps; j++) {
                    var uj = u0 + du * j;
                    var kj = this._curveSlope(u0 + du * (j - 0.5));
                    tx -= kj * du * h;
                    if (j % 16 === 0) {
                        var nn = 1 / Math.sqrt(1 + kj * kj);
                        ctx.beginPath();
                        ctx.moveTo(tx, h * (1 - uj));
                        ctx.lineTo(tx + nn * 14, h * (1 - uj) - kj * nn * 14);
                        ctx.stroke();
                    }
                }
            } else {
                var a = c.a, b = c.b || 0;
                var cx = w * 0.5, cy = h / 2;
                var sx2, sy2, dy0, dy1;
                if (ref && typeof ref.ox === 'number') {
                    sx2 = ref.ox * w; sy2 = ref.oy * h;
                    dy0 = ref.y0 * h; dy1 = ref.y1 * h;
                } else {
                    sx2 = cx; sy2 = cy; dy0 = -h / 2; dy1 = h / 2;
                }

                ctx.strokeStyle = 'rgba(255,255,255,0.22)';
                ctx.setLineDash([4, 4]);
                ctx.beginPath();
                ctx.moveTo(sx2, sy2 + dy0);
                ctx.lineTo(sx2, sy2 + dy1);
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.strokeStyle = 'rgba(90,200,255,0.95)';
                ctx.lineWidth = 2;
                ctx.beginPath();
                for (var q = 0; q <= 1.0001; q += 1 / 80) {
                    var dy = dy0 + (dy1 - dy0) * q;
                    var x2 = sx2 + a * dy + b * dy * dy;
                    var y2 = sy2 + dy;
                    if (q === 0) ctx.moveTo(x2, y2); else ctx.lineTo(x2, y2);
                }
                ctx.stroke();

                ctx.strokeStyle = 'rgba(255,190,120,0.9)';
                ctx.lineWidth = 1;
                for (var q2 = 0.1; q2 < 1; q2 += 0.2) {
                    var dy2 = dy0 + (dy1 - dy0) * q2;
                    var k = a + 2 * b * dy2;
                    var x3 = sx2 + a * dy2 + b * dy2 * dy2;
                    var y3 = sy2 + dy2;
                    var n = 1 / Math.sqrt(1 + k * k);
                    ctx.beginPath();
                    ctx.moveTo(x3, y3);
                    ctx.lineTo(x3 + n * 14, y3 - k * n * 14);
                    ctx.stroke();
                }
            }

            var lastGid = null, last = null, peak = 0;
            for (var i = this._gestureLog.length - 1; i >= 0; i--) {
                if (this._gestureLog[i].gid != null) { lastGid = this._gestureLog[i].gid; break; }
            }
            for (var j = 0; j < this._gestureLog.length; j++) {
                var rec = this._gestureLog[j];
                if (rec.gid !== lastGid) continue;
                if (rec.hAcc != null) {
                    last = rec;
                    if (Math.abs(rec.hAcc) > peak) peak = Math.abs(rec.hAcc);
                }
            }
            last = last || {};
            ctx.fillStyle = 'rgba(255,255,255,0.75)';
            ctx.font = '10px monospace';
            if (typeof c.k0 === 'number') {
                ctx.fillText('k0=' + c.k0.toFixed(2) + ' k1=' + (c.k1 || 0).toFixed(2), 8, 14);
            } else {
                ctx.fillText('a=' + c.a.toFixed(2) + ' b=' + (c.b || 0).toFixed(4), 8, 14);
            }
            ctx.fillText('axis=' + (last.axis || '-') +
                         ' peak=' + Math.round(peak) +
                         ' focus=' + (last.focus || this._focus), 8, h - 8);
        },

        // Least-squares fit of dx = a*dy + b*dy² through the stroke origin.
        // Points closer than 12px vertically are ignored (touch settling).
        _fitThumbCurve: function(points) {
            var n = 0, s2 = 0, s3 = 0, s4 = 0, t1 = 0, t2 = 0;
            var i, x, y;
            for (i = 0; i < points.length; i++) {
                x = points[i].dx; y = points[i].dy;
                if (Math.abs(y) < 12) continue;
                s2 += y * y; s3 += y * y * y; s4 += y * y * y * y;
                t1 += x * y; t2 += x * y * y; n++;
            }
            if (n < 8) return null;
            var det = s2 * s4 - s3 * s3;
            if (Math.abs(det) < 1e-6) return null;
            var a = (t1 * s4 - t2 * s3) / det;
            var b = (s2 * t2 - s3 * t1) / det;
            var ss = 0, max = 0, m = 0;
            for (i = 0; i < points.length; i++) {
                x = points[i].dx; y = points[i].dy;
                if (Math.abs(y) < 12) continue;
                var e = x - (a * y + b * y * y);
                ss += e * e; m++;
                if (Math.abs(e) > max) max = Math.abs(e);
            }
            if (!m) return null;
            return { a: a, b: b, sigma: Math.sqrt(ss / m), maxRes: max, n: m };
        },

        // A fast flick counts even below the distance threshold. Used for the
        // raw-x judgments only (a gesture that starts left/right, and the
        // post-curve part of a vertical-first one); the curve's own drift can
        // therefore never produce a flick.
        _flickTarget: function(focus, dx, vx, minV) {
            var v = (minV == null) ? 0.5 : minV;
            if (Math.abs(dx) < 16) return focus;
            if (vx > v && focus === 'categories') return 'apps';
            if (vx < -v && focus === 'apps') return 'categories';
            return focus;
        },

        // One step of horizontal movement in the thumb's local frame.
        //
        // The fitted curve dx = a*dy + b*dy² is the natural lateral drift of
        // an up/down stroke. At vertical offset y the tangent is (k, 1), so
        // the local horizontal (normal) component of a step is
        //     (dx - k*dy) / sqrt(1 + k²).
        // Walking along the curve contributes zero, however much it drifts
        // near the top.
        //
        // A step within 35° of the local vertical is still vertical: a hand
        // that scrolls straight (or only slightly off the drawn arc) must not
        // charge a horizontal switch a few pixels at a time. Only a clear
        // sideways step counts; the caller resets its accumulator when this
        // returns 0.
        //
        // Without a calibration, assume an unknown symmetric drift and absorb
        // up to 35% of the vertical travel from each step.
        // Sliding-window pointer velocity over the last ~120ms. A long, slow
        // drift has a low velocity; only a deliberate sideways movement should
        // reach the switch thresholds.
        _windowVel: function(g, now, x, y) {
            var h = g.hist;
            h.push({ t: now, x: x, y: y });
            while (h.length > 2 && now - h[0].t > 120) h.shift();
            var a = h[0], b = h[h.length - 1];
            var dt = b.t - a.t;
            if (dt < 16) return { vx: 0, vy: 0 };
            return { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt };
        },

        _swipeStep: function(dx, dy, y, u) {
            var c = this._calib;
            if (c && typeof c.k0 === 'number') {
                var k = this._curveSlope(u);
                if (k == null) k = 0;
                var n = ((dx || 0) - k * (dy || 0)) / Math.sqrt(1 + k * k);
                var len = Math.sqrt((dx || 0) * (dx || 0) + (dy || 0) * (dy || 0));
                // Signed and symmetric: positive = right of the curve,
                // negative = left. The dead zone uses |n|.
                if (len < 1 || Math.abs(n) < len * 0.574) return 0;
                return n;
            }
            if (c && typeof c.a === 'number') {
                var at = (y || 0) + (dy || 0) / 2;
                var k2 = c.a + 2 * (c.b || 0) * at;
                var n2 = ((dx || 0) - k2 * (dy || 0)) / Math.sqrt(1 + k2 * k2);
                var len2 = Math.sqrt((dx || 0) * (dx || 0) + (dy || 0) * (dy || 0));
                if (len2 < 1 || Math.abs(n2) < len2 * 0.574) return 0;
                return n2;
            }
            // No calibration: use the default straight-vertical curve
            // (k(u) = 0). The same 35° gate absorbs the natural drift.
            var n0 = dx || 0;
            var len0 = Math.sqrt(n0 * n0 + (dy || 0) * (dy || 0));
            if (len0 < 1 || Math.abs(n0) < len0 * 0.574) return 0;
            return n0;
        },

        // ===== On-menu gesture calibration =====
        // Calibration happens on the real start menu: the drawn path and the
        // gesture share one coordinate space. The menu dims, its normal
        // gestures are suspended, and the user draws one natural up/down
        // round trip. The local slope k = dx/dy is fitted as a function of
        // normalized height u (0 = bottom, 1 = top).
        _curveSlope: function(u) {
            var c = this._calib;
            if (!c || typeof c.k0 !== 'number') return null;
            u = Math.max(0, Math.min(1, u || 0));
            var k = c.k0 + (c.k1 || 0) * u;
            return Math.max(-2, Math.min(2, k));
        },

        // Weighted least squares k(u) = k0 + k1*u from mostly-vertical
        // segments of the strokes drawn on the menu.
        _fitThumbSlope: function(strokes, height) {
            var samples = [];
            (strokes || []).forEach(function(s) {
                for (var i = 1; i < s.points.length; i++) {
                    var p0 = s.points[i - 1], p1 = s.points[i];
                    var dx = p1.x - p0.x, dy = p1.y - p0.y;
                    if (Math.abs(dy) < 4) continue;
                    var k = dx / dy;
                    if (Math.abs(k) > 2) continue;
                    var u = 1 - ((p0.y + p1.y) / 2) / height;
                    if (u < 0 || u > 1) continue;
                    samples.push({ u: u, k: k, w: Math.abs(dy) });
                }
            });
            if (samples.length < 8) return null;
            var sw = 0, su = 0, sk = 0, suu = 0, suk = 0;
            samples.forEach(function(s) {
                sw += s.w; su += s.w * s.u; sk += s.w * s.k;
                suu += s.w * s.u * s.u; suk += s.w * s.u * s.k;
            });
            var det = sw * suu - su * su;
            if (Math.abs(det) < 1e-6) return null;
            var k0 = (sk * suu - suk * su) / det;
            var k1 = (sw * suk - su * sk) / det;
            var ss = 0, max = 0, m = 0;
            samples.forEach(function(s) {
                var e = s.k - (k0 + k1 * s.u);
                ss += s.w * e * e; m += s.w;
                if (Math.abs(e) > max) max = Math.abs(e);
            });
            return { k0: k0, k1: k1, sigma: Math.sqrt(ss / m), maxRes: max, n: samples.length };
        },

        _openCalibration: function(onDone) {
            return this._startCalibration(onDone);
        },

        _startCalibration: function(onDone) {
            var self = this;
            var menuEl = this._menuEl();
            if (!menuEl || this._calibMode) return;
            this._calibMode = true;
            this.show();
            menuEl.classList.add('menu-calibrating');

            var box = document.createElement('div');
            box.className = 'menu-calib-overlay';
            box.innerHTML =
                '<canvas class="menu-calib-canvas"></canvas>' +
                '<div class="menu-calib-head">' +
                    '<div class="menu-calib-title">' + _('Gesture calibration') + '</div>' +
                    '<div class="menu-calib-tip">' + _('Purpose: learn the natural sideways drift of your up/down swipe so it is not mistaken for a left/right switch.') + '</div>' +
                    '<div class="menu-calib-tip">' + _('Draw once from bottom to top and back on the menu, then tap Save. Without calibration, a default vertical curve is used.') + '</div>' +
                    '<div class="menu-calib-legend">' +
                        '<span><i class="lg-saved"></i>' + _('Saved') + '</span>' +
                        '<span><i class="lg-stroke"></i>' + _('Stroke') + '</span>' +
                        '<span><i class="lg-fit"></i>' + _('Fit') + '</span>' +
                    '</div>' +
                    '<div class="menu-calib-status"></div>' +
                '</div>' +
                '<div class="menu-calib-actions">' +
                    '<label class="menu-calib-show"><input type="checkbox" class="menu-calib-show-curve"' + (self._showCurve ? ' checked' : '') + '> ' + _('Show curve on desktop') + '</label>' +
                    '<span class="menu-calib-spacer"></span>' +
                    '<button type="button" class="menu-calib-reset">' + _('Reset') + '</button>' +
                    '<button type="button" class="menu-calib-cancel">' + _('Cancel') + '</button>' +
                    '<button type="button" class="menu-calib-save" disabled>' + _('Save') + '</button>' +
                '</div>';
            menuEl.appendChild(box);
            box.addEventListener('mousedown', function(e) { e.stopPropagation(); });

            var canvas = box.querySelector('.menu-calib-canvas');
            var status = box.querySelector('.menu-calib-status');
            var saveBtn = box.querySelector('.menu-calib-save');
            var ctx = canvas.getContext('2d');
            var strokes = [];
            var cur = null;
            var fit = null;
            var saveBusy = false;
            var W = 0, H = 0;
            var DPR = window.devicePixelRatio || 1;

            function size() {
                var r = canvas.getBoundingClientRect();
                W = Math.max(120, r.width);
                H = Math.max(120, r.height);
                canvas.width = Math.round(W * DPR);
                canvas.height = Math.round(H * DPR);
                ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
                redraw();
            }

            function drawStroke(s, color) {
                if (!s.points.length) return;
                ctx.strokeStyle = color;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(s.points[0].x, s.points[0].y);
                for (var i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i].x, s.points[i].y);
                ctx.stroke();
            }

            function bounds() {
                var minY = H, maxY = 0, minX = W, maxX = 0;
                strokes.forEach(function(s) {
                    s.points.forEach(function(p) {
                        if (p.y < minY) minY = p.y;
                        if (p.y > maxY) maxY = p.y;
                        if (p.x < minX) minX = p.x;
                        if (p.x > maxX) maxX = p.x;
                    });
                });
                return { minY: minY, maxY: maxY, minX: minX, maxX: maxX };
            }

            // Draw the profile that is currently saved (green), so reopening
            // the calibration shows what is in effect.
            function drawSavedCurve() {
                var c = self._calib;
                if (!c) return;
                var ref = c.ref || {};
                ctx.strokeStyle = 'rgba(90,230,140,0.95)';
                ctx.lineWidth = 2;
                if (typeof c.k0 === 'number') {
                    var sx = (typeof ref.ox === 'number' ? ref.ox : 0.5) * W;
                    var u0 = (typeof ref.u0 === 'number' ? ref.u0 : 0);
                    var u1 = (typeof ref.u1 === 'number' ? ref.u1 : 1);
                    if (u1 < u0) { var tmp = u0; u0 = u1; u1 = tmp; }
                    var y0 = (1 - u0) * H;
                    var x = sx;
                    ctx.beginPath();
                    ctx.moveTo(x, y0);
                    var steps = 80, du = (u1 - u0) / steps;
                    for (var i = 1; i <= steps; i++) {
                        var um = u0 + du * (i - 0.5);
                        x -= (c.k0 + (c.k1 || 0) * um) * du * H;
                        ctx.lineTo(x, H * (1 - (u0 + du * i)));
                    }
                    ctx.stroke();
                } else if (typeof c.a === 'number') {
                    var sx2 = (typeof ref.ox === 'number' ? ref.ox : 0.5) * W;
                    var sy2 = (typeof ref.oy === 'number' ? ref.oy : 0.5) * H;
                    var dy0 = (typeof ref.y0 === 'number' ? ref.y0 : -0.5) * H;
                    var dy1 = (typeof ref.y1 === 'number' ? ref.y1 : 0.5) * H;
                    ctx.beginPath();
                    for (var q = 0; q <= 1.0001; q += 1 / 80) {
                        var dy = dy0 + (dy1 - dy0) * q;
                        var x2 = sx2 + c.a * dy + (c.b || 0) * dy * dy;
                        var y2 = sy2 + dy;
                        if (q === 0) ctx.moveTo(x2, y2); else ctx.lineTo(x2, y2);
                    }
                    ctx.stroke();
                }
            }

            // Draw the fitted k(u) through the bottom-most point, over the
            // drawn vertical range, so it can be compared with the stroke.
            function drawFit() {
                if (!fit || !strokes.length) return;
                var b = bounds();
                if (b.maxY - b.minY < 1) return;
                var bottom = null;
                strokes.forEach(function(s) {
                    s.points.forEach(function(p) {
                        if (!bottom || p.y > bottom.y) bottom = p;
                    });
                });
                var u0 = 1 - b.maxY / H, u1 = 1 - b.minY / H;
                var x = bottom.x;
                ctx.strokeStyle = 'rgba(255,190,120,0.95)';
                ctx.lineWidth = 2;
                ctx.setLineDash([5, 4]);
                ctx.beginPath();
                ctx.moveTo(x, b.maxY);
                var steps = 80, du = (u1 - u0) / steps;
                for (var i = 1; i <= steps; i++) {
                    var um = u0 + du * (i - 0.5);
                    x -= (fit.k0 + fit.k1 * um) * du * H;
                    ctx.lineTo(x, H * (1 - (u0 + du * i)));
                }
                ctx.stroke();
                ctx.setLineDash([]);
            }

            function redraw() {
                ctx.clearRect(0, 0, W, H);
                ctx.strokeStyle = 'rgba(255,255,255,0.10)';
                ctx.lineWidth = 1;
                ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
                drawSavedCurve();
                strokes.forEach(function(s) { drawStroke(s, 'rgba(120,190,255,0.9)'); });
                drawFit();
                if (cur) drawStroke(cur, 'rgba(255,255,255,0.95)');
            }

            function begin(x, y) {
                cur = { points: [{ x: x, y: y }] };
            }

            function move(x, y) {
                if (!cur) return;
                var p = cur.points[cur.points.length - 1];
                if (Math.abs(x - p.x) + Math.abs(y - p.y) < 4) return;
                cur.points.push({ x: x, y: y });
                redraw();
            }

            function end() {
                if (!cur) return;
                var pts = cur.points;
                if (pts.length < 6) {
                    status.textContent = _('draw a longer up/down stroke');
                    cur = null; redraw(); return;
                }
                var minY = H, maxY = 0, pathV = 0, pathH = 0;
                for (var i = 0; i < pts.length; i++) {
                    if (pts[i].y < minY) minY = pts[i].y;
                    if (pts[i].y > maxY) maxY = pts[i].y;
                    if (i) {
                        pathV += Math.abs(pts[i].y - pts[i - 1].y);
                        pathH += Math.abs(pts[i].x - pts[i - 1].x);
                    }
                }
                if (maxY - minY < 120 || pathV < pathH * 1.2) {
                    status.textContent = _('draw a longer up/down stroke');
                    cur = null; redraw(); return;
                }
                strokes.push(cur);
                fit = self._fitThumbSlope(strokes, H);
                if (fit) {
                    status.textContent = _('Fit') + ': k=' + fit.k0.toFixed(2) +
                        '→' + (fit.k0 + fit.k1).toFixed(2) +
                        ' · ' + _('wobble:') + ' ' + Math.round(fit.maxRes * 100) / 100;
                    saveBtn.disabled = false;
                } else {
                    status.textContent = _('draw a longer up/down stroke');
                    saveBtn.disabled = true;
                }
                cur = null;
                redraw();
            }

            function evPos(e) {
                var t = (e.touches && e.touches[0]) || e;
                var r = canvas.getBoundingClientRect();
                return { x: t.clientX - r.left, y: t.clientY - r.top };
            }

            canvas.addEventListener('touchstart', function(e) {
                e.preventDefault(); e.stopPropagation();
                var p = evPos(e); begin(p.x, p.y);
            }, { passive: false });
            canvas.addEventListener('touchmove', function(e) {
                e.preventDefault(); e.stopPropagation();
                var p = evPos(e); move(p.x, p.y);
            }, { passive: false });
            canvas.addEventListener('touchend', function(e) {
                e.preventDefault(); e.stopPropagation();
                end();
            }, { passive: false });
            canvas.addEventListener('touchcancel', function() { cur = null; redraw(); });
            canvas.addEventListener('mousedown', function(e) {
                e.stopPropagation();
                var p = evPos(e); begin(p.x, p.y);
            });
            canvas.addEventListener('mousemove', function(e) {
                if (!cur) return;
                var p = evPos(e); move(p.x, p.y);
            });
            canvas.addEventListener('mouseup', function() { end(); });

            function finish(saved) {
                if (!self._calibMode) return;
                self._calibMode = false;
                menuEl.classList.remove('menu-calibrating');
                box.remove();
                document.removeEventListener('keydown', onKey);
                if (saved && typeof onDone === 'function') onDone();
                self._updateCurveOverlay();
            }

            function commit() {
                if (saveBusy || !fit || !strokes.length) return;
                saveBusy = true;
                var b = bounds();
                var bottom = null;
                strokes.forEach(function(s) {
                    s.points.forEach(function(p) {
                        if (!bottom || p.y > bottom.y) bottom = p;
                    });
                });
                var ref = {
                    ox: bottom.x / W,
                    u0: 1 - b.maxY / H,
                    u1: 1 - b.minY / H
                };
                self._saveCalibration({
                    v: 5,
                    k0: fit.k0, k1: fit.k1,
                    sigma: fit.sigma, maxRes: fit.maxRes,
                    ref: ref, ts: Date.now()
                });
                status.textContent = _('Calibration saved');
                setTimeout(function() { finish(true); }, 350);
            }

            function reset() {
                strokes = [];
                cur = null;
                fit = null;
                self._resetCalibration();
                status.textContent = _('Calibration reset');
                saveBtn.disabled = true;
                redraw();
                if (typeof onDone === 'function') onDone();
            }

            function onKey(e) {
                if (e.key === 'Escape') { e.preventDefault(); finish(false); }
            }
            document.addEventListener('keydown', onKey);

            var showCurve = box.querySelector('.menu-calib-show-curve');
            showCurve.addEventListener('change', function() {
                self._showCurve = showCurve.checked;
                try {
                    localStorage.setItem('luci-desktop-gesture-show-curve', showCurve.checked ? '1' : '0');
                } catch (e) {}
                self._updateCurveOverlay();
            });

            // Delegate the action buttons. A tap can end as pointerup/touchend
            // before the synthetic click (some mobile/WebDriver paths do not
            // deliver the click to a button over a canvas), so all three are
            // accepted with a short debounce.
            var lastAction = 0;
            function action(e) {
                var el = e.target.closest && e.target.closest('.menu-calib-save, .menu-calib-cancel, .menu-calib-reset');
                if (!el) return;
                var now = Date.now();
                if (now - lastAction < 300) return;
                lastAction = now;
                if (el.classList.contains('menu-calib-save')) commit();
                else if (el.classList.contains('menu-calib-cancel')) finish(false);
                else reset();
            }
            box.addEventListener('click', action);
            box.addEventListener('pointerup', action);
            box.addEventListener('touchend', action);
            box.__commit = commit;

            size();
            if (window.requestAnimationFrame) window.requestAnimationFrame(size);
        },

        bindEvents: function() {
            // Bind once: a second call would stack duplicate handlers and
            // every gesture/click would fire twice.
            if (this._eventsBound) return;
            this._eventsBound = true;
            var self = this;
            var menuEl = document.getElementById('start-menu');
            if (!menuEl) return;
            /* Scrolling the app list must not launch the app under the finger. */
            if (window.LuCIDesktop && LuCIDesktop.suppressClickAfterDrag) {
                LuCIDesktop.suppressClickAfterDrag(menuEl, 'menu');
            }

            // Hover to switch category (KDE-style) — checks setting dynamically
            menuEl.addEventListener('mouseover', function(e) {
                if (self._calibMode) return;
                if (!self._readSetting('menu_hover_mode', true)) return;
                var catItem = e.target.closest('.menu-category-item');
                if (catItem) {
                    var catId = catItem.getAttribute('data-category');
                    self.showCategory(catId);
                }
            });

            // Clicks: category switch, app open, blank-area confirm (mobile).
            menuEl.addEventListener('click', function(e) {
                if (self._calibMode) return;
                // Swipe suppression backstop (the shared guard also covers it).
                if (Date.now() < (self._suppressTapUntil || 0)) {
                    e.preventDefault();
                    return;
                }

                var catItem = e.target.closest('.menu-category-item');
                if (catItem) {
                    var catId = catItem.getAttribute('data-category');
                    // Tapping the category column returns the swipe focus to
                    // it; the right column still switches category (399 look).
                    if (self._isMobile()) self._setFocus('categories');
                    self.showCategory(catId);
                    return;
                }

                // Menu item click — direct open.
                var item = e.target.closest('.menu-item');
                if (item) {
                    var href = item.getAttribute('data-href');
                    var title = item.getAttribute('data-title') || '';
                    if (href) {
                        WM.open(href, title);
                        self.hide();
                    }
                    return;
                }

                // Mobile: a tap on the app column's blank area opens the
                // highlighted row. Scrollbar-gutter clicks are ignored.
                if (self._isMobile() && self._focus === 'apps') {
                    var pane = e.target.closest && e.target.closest('.menu-items');
                    if (pane) {
                        var rect = pane.getBoundingClientRect();
                        if (e.clientX <= rect.left + pane.clientWidth + 1) {
                            self._confirmSelection();
                        }
                    }
                }
            });

            // ===== Touch gestures =====
            // Mobile: vertical swipe moves the category (focus=categories) or
            // the highlighted app row (focus=apps, entered with a right
            // swipe); a left swipe returns to the categories. A gesture that
            // starts left/right uses fixed thresholds; one that starts up/down
            // measures its lateral part against the calibrated thumb curve
            // (one switch per touch, vertical keeps running). Desktop touch
            // screens keep the old vertical category paging. The two-column
            // layout itself never moves.
            var g = null;
            var STEP = 48;

            menuEl.addEventListener('touchstart', function(e) {
                g = null;
                if (self._calibMode) return;
                if (!e.touches || e.touches.length !== 1) return;
                if (e.target.closest && e.target.closest('.menu-search')) return;
                var t = e.touches[0];
                STEP = self._readSettingNum('swipe_step', 48);
                self._suppressTapUntil = 0;   // a new touch re-arms taps
                var gid = ++self._gestureSeq;
                var mr = menuEl.getBoundingClientRect();
                g = {
                    gid: gid,
                    sx: t.clientX, sy: t.clientY,
                    lastX: t.clientX, lastY: t.clientY,
                    moved: false,
                    edge: t.clientX < 24,
                    steps: 0,     // legacy desktop-touch accumulator
                    vAcc: 0,      // vertical step remainder
                    lastT: Date.now(), lastVX: t.clientX, vx: 0,
                    axis: null,   // 'v' or 'h', fixed after 24px of travel
                    hy: 0,        // vertical offset for the legacy curve
                    hAcc: 0,      // horizontal displacement in the judgment space
                    hx: 0,        // raw x after the curve's one switch
                    curveUsed: false,
                    menuTop: mr.top, menuH: mr.height || 1,
                    hist: []
                };
                self._logGesture({ ev: 'start', gid: gid, x: t.clientX, y: t.clientY, focus: self._focus });
            }, { passive: true });

            menuEl.addEventListener('touchmove', function(e) {
                if (self._calibMode) return;
                if (!g || !e.touches || e.touches.length !== 1) return;
                var t = e.touches[0];
                var dx = t.clientX - g.lastX;
                var dy = t.clientY - g.lastY;
                g.lastX = t.clientX;
                g.lastY = t.clientY;
                if (Math.abs(t.clientX - g.sx) > 10 || Math.abs(t.clientY - g.sy) > 10) g.moved = true;

                // Desktop touch: legacy vertical category paging. Horizontal
                // contributes nothing (the old "left = next" alias is gone).
                if (!self._isMobile()) {
                    if (Math.abs(dy) < Math.abs(dx)) return;
                    var total0 = Math.trunc((t.clientY - g.sy) / STEP);
                    var delta0 = total0 - g.steps;
                    g.steps = total0;
                    if (delta0) {
                        var d0 = delta0 > 0 ? 1 : -1;
                        for (var n0 = 0; n0 < Math.abs(delta0); n0++) {
                            if (!self._swipeCategory(d0)) break;
                        }
                    }
                    return;
                }

                // Decide the gesture axis once, but not from the first few
                // pixels: the thumb's own arc makes a vertical start lean
                // sideways. Wait for 24px of travel and require a clear
                // horizontal majority (1.5× the vertical part); vertical is
                // the default. The travel already spent is carried into the
                // chosen accumulator so nothing is lost.
                if (!g.axis) {
                    var tdx = t.clientX - g.sx;
                    var tdy = t.clientY - g.sy;
                    if (Math.abs(tdx) + Math.abs(tdy) >= 24) {
                        g.axis = (Math.abs(tdx) > Math.abs(tdy) * 1.5 &&
                                  Math.abs(tdx) >= 20) ? 'h' : 'v';
                        if (g.axis === 'h') g.hx = tdx - dx;
                        else g.hy = tdy - dy;
                    }
                }

                // Horizontal flick velocity, sampled over real frame gaps.
                var now = Date.now();
                var win = self._windowVel(g, now, t.clientX, t.clientY);
                var dtV = now - g.lastT;
                if (dtV >= 8) {
                    g.vx = (t.clientX - g.lastVX) / dtV;
                    g.lastVX = t.clientX;
                    g.lastT = now;
                }

                // Edge gestures belong to the system back: never take their
                // horizontal movement.
                if (!g.edge) {
                    if (e.cancelable) e.preventDefault();
                    var w = self._menuWidth();
                    // Direct left/right (option A) plus the vertical-first
                    // rules. A switch needs a distance AND either a clear
                    // sideways velocity or a larger deliberate distance; a
                    // long slow drift can never accumulate into a return.
                    var ENTER = 0.08, ENTER_SLOW = 0.15, V_ENTER = 0.30;
                    var BACK = 0.45, BACK_SLOW = 0.55, V_BACK = 0.35;
                    var DIRECT_ENTER = 0.06, DIRECT_BACK = 0.30, FLICK = 0.5;
                    var step = 0;
                    if (g.axis === 'h') {
                        // Started left/right: raw x, never the curve.
                        g.hx += dx;
                        var flick = self._flickTarget(self._focus, g.hx, win.vx, FLICK);
                        if (g.hx > w * DIRECT_ENTER || (flick === 'apps' && self._focus !== 'apps')) {
                            if (self._focus !== 'apps') self._setFocus('apps');
                            g.hx = 0;
                        } else if (g.hx < -w * DIRECT_BACK || (flick === 'categories' && self._focus !== 'categories')) {
                            if (self._focus !== 'categories') self._setFocus('categories');
                            g.hx = 0;
                        }
                    } else if (g.axis === 'v' && !g.curveUsed) {
                        // Started up/down: project every step onto the curve's
                        // local normal. A vertical step clears the accumulator,
                        // so a long straight scroll never builds a switch.
                        // Current finger height in the menu: 0 = bottom,
                        // 1 = top. The slope profile is a function of this.
                        var uNow = 1 - (t.clientY - g.menuTop) / g.menuH;
                        uNow = Math.max(0, Math.min(1, uNow));
                        var kv = self._curveSlope(uNow);
                        var vlat = win.vx;
                        if (kv != null) {
                            vlat = (win.vx - kv * win.vy) / Math.sqrt(1 + kv * kv);
                        }
                        step = self._swipeStep(dx, dy, g.hy, uNow);
                        g.hy += dy;
                        if (step) g.hAcc += step;
                        else g.hAcc = 0;
                        // The signed normal picks the side: positive = right
                        // of the curve (toward apps), negative = left (toward
                        // categories). One profile serves both sides; only the
                        // thresholds differ (enter vs deliberate return).
                        if (g.hAcc > w * ENTER &&
                            (vlat > V_ENTER || g.hAcc > w * ENTER_SLOW)) {
                            if (self._focus !== 'apps') {
                                self._setFocus('apps');
                                g.curveUsed = true;
                                g.hx = 0;
                            }
                            g.hAcc = 0;
                        } else if (g.hAcc < -w * BACK &&
                                   (vlat < -V_BACK || g.hAcc < -w * BACK_SLOW)) {
                            if (self._focus !== 'categories') {
                                self._setFocus('categories');
                                g.curveUsed = true;
                                g.hx = 0;
                            }
                            g.hAcc = 0;
                        }
                    } else if (g.axis === 'v') {
                        // The curve already made its one switch. Keep using a
                        // local baseline: a mostly-vertical step re-centers it,
                        // so slow drift cannot add up to a return.
                        if (Math.abs(dx) < Math.abs(dy) * 0.58) g.hx = 0;
                        else g.hx += dx;
                        if (g.hx > w * ENTER &&
                            (win.vx > V_ENTER || g.hx > w * ENTER_SLOW)) {
                            if (self._focus !== 'apps') self._setFocus('apps');
                            g.hx = 0;
                        } else if (g.hx < -w * BACK &&
                                   (win.vx < -V_BACK || g.hx < -w * BACK_SLOW)) {
                            if (self._focus !== 'categories') self._setFocus('categories');
                            g.hx = 0;
                        }
                    }
                }

                // Vertical runs independently of the horizontal judgment:
                // right → apps, then straight down (or back up) in the same
                // touch. The axis only selects the horizontal rule; it never
                // blocks vertical movement.
                if (dy) {
                    g.vAcc += dy;
                    while (Math.abs(g.vAcc) >= STEP) {
                        var dir = g.vAcc > 0 ? 1 : -1;
                        if (self._focus === 'apps') self._moveAppSelection(dir);
                        else self._swipeCategory(dir);
                        g.vAcc -= dir * STEP;
                    }
                }

                self._logGesture({
                    ev: 'move', gid: g.gid, dx: dx, dy: dy,
                    axis: g.axis, hy: Math.round(g.hy),
                    step: Math.round(step * 10) / 10,
                    hAcc: Math.round(g.hAcc * 10) / 10,
                    hx: Math.round(g.hx * 10) / 10,
                    focus: self._focus
                });
            }, { passive: false });

            menuEl.addEventListener('touchend', function() {
                if (self._calibMode) return;
                if (!g) return;
                var was = g;
                g = null;
                if (was.moved) self._suppressTapUntil = Date.now() + 350;
                self._logGesture({
                    ev: 'end', gid: was.gid, axis: was.axis,
                    hAcc: Math.round(was.hAcc * 10) / 10,
                    hx: Math.round(was.hx * 10) / 10,
                    focus: self._focus
                });
            }, { passive: true });

            menuEl.addEventListener('touchcancel', function() {
                if (self._calibMode) return;
                g = null;
            }, { passive: true });

            // Right-click on menu item → Pin to Desktop
            menuEl.addEventListener('contextmenu', function(e) {
                if (self._calibMode) return;
                var item = e.target.closest('.menu-item');
                if (!item) return;
                var href = item.getAttribute('data-href');
                var title = item.getAttribute('data-title') || '';
                if (!href) return;
                e.preventDefault();
                self.showPinMenu(e.clientX, e.clientY, href, title);
            });

            // Search
            var searchInput = document.getElementById('menu-search-input');
            if (searchInput) {
                searchInput.addEventListener('input', function() {
                    self.filter(this.value);
                });
            }

            // Close on outside click
            document.addEventListener('mousedown', function(e) {
                if (self._calibMode) return;
                if (visible && !menuEl.contains(e.target) && e.target.id !== 'btn-start') {
                    self.hide();
                }
            });

            // Logout button
            var logoutBtn = menuEl.querySelector('.menu-logout-btn');
            if (logoutBtn) {
                logoutBtn.addEventListener('click', function() {
                    if (confirm(_('Are you sure you want to logout?'))) {
                        window.top.location.href = '/cgi-bin/luci/admin/logout';
                    }
                });
            }

            // Close on Escape
            document.addEventListener('keydown', function(e) {
                if (self._calibMode) return;
                if (e.key === 'Escape' && visible) {
                    self.hide();
                }
            });
        },

        toggle: function() {
            if (visible) {
                this.hide();
            } else {
                this.show();
            }
        },

        show: function(source) {
            var menuEl = document.getElementById('start-menu');
            if (!menuEl) return;
            // q719: the swipe gesture gets its own horizontal slide-in. The class
            // must be set before display flips so the animation starts with it.
            menuEl.classList.remove('menu-in-swipe');
            if (source === 'swipe') menuEl.classList.add('menu-in-swipe');
            // A drag-open leaves animation:none inline; clear it so the
            // keyframe animation can run again.
            menuEl.style.animation = '';
            menuEl.style.display = '';
            visible = true;
            // Mobile always reopens with the swipe focus on the categories;
            // the active category/app memory is kept.
            if (this._isMobile()) this._setFocus('categories');
            // Keep the panel inside the viewport whatever the taskbar
            // position or the configured height. Measured at open time:
            // a bottom taskbar anchors the panel above it, a top taskbar
            // below it, and max-height always leaves the far edge visible
            // (the fixed CSS height used to push the panel off-screen on
            // short viewports / large height settings).
            if (!(window.LuCIDesktop && LuCIDesktop.isMobile())) {
                var tb = document.getElementById('taskbar');
                var tbRect = tb ? tb.getBoundingClientRect() : null;
                var gap = 8;
                if (tbRect && tbRect.top > window.innerHeight / 2) {
                    menuEl.style.top = 'auto';
                    menuEl.style.bottom = Math.max(gap, window.innerHeight - tbRect.top + 4) + 'px';
                    menuEl.style.maxHeight = Math.max(180, tbRect.top - gap) + 'px';
                } else if (tbRect) {
                    menuEl.style.bottom = 'auto';
                    menuEl.style.top = (tbRect.bottom + 4) + 'px';
                    menuEl.style.maxHeight = Math.max(180, window.innerHeight - tbRect.bottom - gap) + 'px';
                } else {
                    menuEl.style.maxHeight = Math.max(180, window.innerHeight - gap * 2) + 'px';
                }
            }
            // Version footer (data-version on #start-menu) refreshes on open
            var verEl = menuEl.querySelector('.menu-footer-ver');
            if (verEl && window.__DESKTOP_THEME_VERSION__) {
                verEl.textContent = _('Desktop Theme v') + window.__DESKTOP_THEME_VERSION__;
            }
            this._updateCurveOverlay();
            // Focus search input (desktop only — on mobile the autofocus
            // pops the soft keyboard, which covers the menu)
            setTimeout(function() {
                if (window.LuCIDesktop && LuCIDesktop.isMobile()) return;
                var input = document.getElementById('menu-search-input');
                if (input) input.focus();
            }, 50);
        },

        hide: function() {
            if (this._calibMode) return;   // Cancel/Save leaves calibration
            var menuEl = document.getElementById('start-menu');
            if (!menuEl) return;
            menuEl.style.display = 'none';
            visible = false;
        },

        showPinMenu: function(x, y, url, title) {
            // Reuse the SINGLE popup-menu factory in desktop-menus.js: it
            // renders the items first, then clamps the real width AND height
            // into the viewport. This used to be a second copy of the
            // placement math — one that worked only because it happened to
            // measure after innerHTML, while the desktop menus did not.
            var make = window.LuCIDesktop && LuCIDesktop.desktopMenus && LuCIDesktop.desktopMenus._makeMenu;
            var html = '<div class="context-item" data-action="pin">' + _('Pin to Desktop') + '</div>';
            var menu;
            if (typeof make === 'function') {
                menu = make(x, y, html);
            } else {
                // Defensive only (desktop-menus.js not loaded yet): show the
                // action unclamped rather than lose it. Placement math must
                // not be duplicated here.
                menu = document.createElement('div');
                menu.className = 'context-menu';
                menu.innerHTML = html;
                menu.style.cssText = 'position:fixed;left:' + x + 'px;top:' + y + 'px;';
                document.body.appendChild(menu);
            }
            menu.id = 'pin-menu';

            var self = this;
            menu.addEventListener('click', function(e) {
                var act = e.target.closest('.context-item');
                if (!act) return;
                if (act.getAttribute('data-action') === 'pin') {
                    // Prompt for display name
                    var name = prompt(_('Desktop label:'), title);
                    if (name && name.trim()) {
                        if (window.Desktop) Desktop.pinItem(url, name.trim());
                    }
                }
                menu.remove();
            });

            // Close on outside click
            setTimeout(function() {
                document.addEventListener('click', function closeMenu() {
                    if (menu.parentNode) menu.remove();
                    document.removeEventListener('click', closeMenu);
                }, {once: true});
            }, 50);
        },

        showCategory: function(catId) {
            // Highlight category in left panel
            var catItems = document.querySelectorAll('#start-menu .menu-category-item');
            catItems.forEach(function(item) {
                item.classList.toggle('active', item.getAttribute('data-category') === catId);
            });

            // Show matching panel in right side
            var panels = document.querySelectorAll('#start-menu .menu-category');
            panels.forEach(function(panel) {
                panel.style.display = panel.getAttribute('data-category') === catId ? '' : 'none';
            });

            this._activeCategory = catId;
            // While the app column owns the focus, keep its highlighted row
            // in sync with the selected category.
            if (this._isMobile() && this._focus === 'apps') this._syncAppSelection(catId);
        },

        filter: function(query) {
            query = (query || '').toLowerCase();
            var items = document.querySelectorAll('#start-menu .menu-item');
            var categories = document.querySelectorAll('#start-menu .menu-category');

            items.forEach(function(item) {
                var title = (item.getAttribute('data-title') || '').toLowerCase();
                if (!query || title.indexOf(query) !== -1) {
                    item.style.display = '';
                } else {
                    item.style.display = 'none';
                }
            });

            // Show/hide category panels based on whether they have visible items
            categories.forEach(function(cat) {
                if (!query) {
                    // Restore: show all category panels
                    cat.style.display = '';
                    return;
                }
                var hasVisible = false;
                var catItems = cat.querySelectorAll('.menu-item');
                catItems.forEach(function(item) {
                    if (item.style.display !== 'none') hasVisible = true;
                });
                cat.style.display = hasVisible ? '' : 'none';
            });

            // Filtering can hide the highlighted row: re-apply the selection
            // over the visible rows while the app column owns the focus.
            if (this._isMobile() && this._focus === 'apps') this._syncAppSelection(this._activeCategory);
        },

        // Numeric theme setting (range fields are stored as strings).
        _readSettingNum: function(key, def) {
            try {
                var t = LuCIDesktop.getSection('theme');
                var v = t ? parseFloat(t[key]) : NaN;
                if (!isNaN(v) && v >= 8 && v <= 400) return v;   // sane bounds
            } catch(e) {}
            return def;
        },

        _readSetting: function(key, def) {
            try {
                var t = LuCIDesktop.getSection('theme');
                if (t && t[key] !== undefined) return t[key] === '1' || t[key] === true;
            } catch(e) {}
            return def;
        }
    };

    function escapeHTML(str) {
        var div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    DESKTOP.register('startmenu', StartMenu);
    window.StartMenu = StartMenu;

    // ===== Edge swipe: open the start menu (touch devices) =====
    // The menu follows the finger: a right swipe reveals it progressively from
    // the left edge, exactly as far as the finger has travelled (user request:
    // "slide a little, show a little"). There is a 28px dead zone first so a
    // tiny touch cannot reveal a sliver by accident; releasing past 35% of the
    // panel width snaps it open, otherwise it animates back. A fast full swipe
    // still opens it with the .menu-in-swipe animation.
    (function bindEdgeSwipe() {
        var sx = 0, sy = 0, st = 0, dx = 0, tracking = false, dragging = false;
        var menuEl = null, menuW = 0;
        var lastX = 0, lastT = 0, vx = 0;
        /* Phone-like page swipe: the panel follows almost immediately (12px is
           only a direction/anti-jitter guard) and the release snaps by either
           distance (30%) or flick velocity, like a home-screen page turn. */
        var MIN_DX = 90, MAX_DY = 45, MAX_MS = 800, DEAD = 12;

        function onDesktopSurface(el) {
            if (!el || !el.closest) return true;
            /* Icons are drag-reorder targets: the panel swipe must not steal
               their touch, or moving an icon also slides the menu out. */
            if (el.closest('.desktop-icon')) return false;
            if (document.documentElement.classList.contains('tb-icon-drag')) return false;
            return !el.closest('.window, #start-menu, #app-switcher, #taskbar, #widget-layer');
        }

        function applyX(px) {
            if (!menuEl) return;
            menuEl.style.animation = 'none';
            menuEl.style.transition = 'none';
            menuEl.style.transform = 'translateX(' + px + 'px)';
            var p = Math.max(0, Math.min(1, (menuW + px) / menuW));
            menuEl.style.opacity = String(0.35 + 0.65 * p);
        }

        function settle(open) {
            if (!menuEl) return;
            /* .menu-drag carries `transition: none !important`, which beats an
               inline transition - drop the class (keeping animation:none so the
               base menu-in keyframe does not restart) and force a reflow so the
               transition starts from the current dragged position. */
            menuEl.classList.remove('menu-drag');
            menuEl.style.animation = 'none';
            menuEl.style.transition = 'transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.28s ease-out';
            void menuEl.offsetWidth;
            menuEl.style.transform = open ? 'translateX(0)' : 'translateX(-' + menuW + 'px)';
            menuEl.style.opacity = open ? '1' : '0';
            setTimeout(function() {
                if (!menuEl) return;
                menuEl.style.transition = '';
                /* Keep animation disabled: removing .menu-drag would otherwise
                   restart the base `menu-in` keyframes and the panel flashes
                   once right after it has fully opened. show() re-enables it. */
                menuEl.style.animation = 'none';
                menuEl.style.transform = '';
                menuEl.style.opacity = '';
                menuEl.classList.remove('menu-drag');
                if (!open) StartMenu.hide();
            }, 330);
        }

        document.addEventListener('touchstart', function(e) {
            if (e.touches.length !== 1 || !onDesktopSurface(e.target)) { tracking = false; return; }
            var t = e.touches[0];
            sx = t.clientX; sy = t.clientY; st = Date.now(); dx = 0;
            lastX = sx; lastT = st; vx = 0;
            tracking = true; dragging = false;
            menuEl = document.getElementById('start-menu');
            menuW = menuEl ? menuEl.offsetWidth : 0;
        }, { passive: true });

        document.addEventListener('touchmove', function(e) {
            if (!tracking || !e.touches || e.touches.length !== 1 || !menuEl) return;
            if (document.documentElement.classList.contains('tb-icon-drag')) { tracking = false; return; }
            var t = e.touches[0];
            dx = t.clientX - sx;
            var dy = t.clientY - sy;
            var now = Date.now();
            /* velocity only over a real frame interval, so a synthetic or
               coalesced pair of events cannot produce a bogus flick. */
            if (now - lastT >= 8) {
                vx = (t.clientX - lastX) / (now - lastT);
                lastX = t.clientX; lastT = now;
            }
            if (Math.abs(dy) > MAX_DY) return;
            if (!dragging && dx > DEAD && menuEl.style.display === 'none') {
                /* class first, then display: otherwise the base menu-in
                   keyframe runs for one frame before .menu-drag lands. */
                menuEl.classList.add('menu-drag');
                menuEl.style.animation = 'none';
                menuEl.style.display = '';
                menuW = menuEl.offsetWidth || menuW;
                dragging = true;
            }
            if (dragging) applyX(-menuW + Math.min(menuW, Math.max(0, dx - DEAD)));
        }, { passive: true });

        document.addEventListener('touchend', function(e) {
            if (!tracking) return;
            tracking = false;
            var t = e.changedTouches && e.changedTouches[0];
            if (!t) return;
            var ddx = t.clientX - sx, ddy = t.clientY - sy;

            if (dragging) {
                dragging = false;
                var progress = Math.min(menuW, Math.max(0, ddx - DEAD));
                /* page-turn feel: distance OR flick velocity snaps it open */
                var open = progress > menuW * 0.3 || vx > 0.45;
                if (open) StartMenu.show();   /* sets visible=true, keeps our transform */
                settle(open);
                return;
            }
            if (Date.now() - st > MAX_MS) return;
            if (ddx < MIN_DX) return;
            if (Math.abs(ddy) > MAX_DY || Math.abs(ddy) > ddx * 0.5) return;
            StartMenu.show('swipe');
        }, { passive: true });

        document.addEventListener('touchcancel', function() { tracking = false; }, { passive: true });
    })();
})();
