/* Desktop Theme — Mobile module
 *
 * Mobile-only features (spec: MOBILE-SPEC.md):
 *   - App switcher: fullscreen "recent apps" view with live thumbnails
 *     (iOS style) — tap a card to switch, ✕ to close.
 *
 * Registers a taskbar button (#btn-switcher) — hidden on desktop by CSS.
 * All behavior is gated on mobile mode, so desktop is untouched.
 */
(function() {
    'use strict';

    var DESKTOP = window.LuCIDesktop;
    if (!DESKTOP) return;

    var IS_MOBILE = window.__IS_MOBILE__ === true ||
        (window.matchMedia && (window.matchMedia('(max-width: 768px)').matches ||
                               window.matchMedia('(pointer: coarse)').matches));
    if (!IS_MOBILE) return;

    var switcher = null;
    var scrollEl = null;
    var btn = document.getElementById('btn-switcher');

    // ===== Dev sandbox: inject mock content into thumbnail iframes =====
    function maybeInjectMock(iframe, title, url) {
        if (!window.__DESKTOP_THEME_VERSION__ || window.__DESKTOP_THEME_VERSION__.indexOf('dev') === -1) return;
        try {
            var doc = iframe.contentDocument;
            if (doc && doc.body) {
                doc.body.style.cssText = 'margin:0;padding:0;background:#f5f6fa;font-family:sans-serif;';
                doc.body.innerHTML =
                    '<div style="padding:40px;">' +
                    '<h2 style="margin:0 0 8px;color:#333;">' + (title || 'Page') + '</h2>' +
                    '<p style="color:#999;font-size:13px;margin:0 0 20px;">🔗 ' + (url || '') + '</p>' +
                    '<p style="color:#666;font-size:13px;margin:0;">📋 本地开发模式</p></div>';
            }
        } catch(e) {}
    }

    // ===== Build switcher overlay (once) =====
    function buildSwitcher() {
        if (switcher) return;
        switcher = document.createElement('div');
        switcher.id = 'app-switcher';
        switcher.className = 'app-switcher';
        switcher.style.display = 'none';
        switcher.innerHTML =
            '<div class="switcher-header">' +
            '  <span class="switcher-title">' + (_('Recent Apps') || 'Recent Apps') + '</span>' +
            '  <button class="switcher-close" title="Close">✕</button>' +
            '</div>' +
            '<div class="switcher-scroll"></div>';
        document.body.appendChild(switcher);
        scrollEl = switcher.querySelector('.switcher-scroll');

        switcher.querySelector('.switcher-close').addEventListener('click', closeSwitcher);
        switcher.addEventListener('click', function(e) {
            if (e.target === switcher || e.target.classList.contains('switcher-scroll')) closeSwitcher();
        });
    }

    // ===== iOS-style parallax: cards scale/fade with distance from center =====
    var rafPending = false;
    function updateParallax() {
        rafPending = false;
        if (!switcher || switcher.style.display === 'none') return;
        var vw = switcher.clientWidth;
        var center = vw / 2;
        var cards = scrollEl.querySelectorAll('.switcher-card');
        cards.forEach(function(card) {
            var rect = card.getBoundingClientRect();
            var cardCenter = rect.left + rect.width / 2;
            var dist = Math.abs(cardCenter - center);
            var t = Math.min(1, dist / (vw * 0.85));
            card.style.transform = 'scale(' + (1 - 0.16 * t) + ')';
            card.style.opacity = String(1 - 0.6 * t);
        });
    }
    function onScroll() {
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(updateParallax);
    }

    // ===== Render current windows as thumbnail cards =====
    function renderCards() {
        scrollEl.innerHTML = '';
        var ids = Object.keys(DESKTOP.windows);
        if (ids.length === 0) {
            scrollEl.innerHTML = '<div class="switcher-empty">' + (_('No apps open') || 'No apps open') + '</div>';
            return;
        }
        ids.forEach(function(id, idx) {
            var w = DESKTOP.windows[id];
            if (!w || !w.el) return;

            var card = document.createElement('div');
            card.className = 'switcher-card' + (DESKTOP.activeWindowId === id ? ' active' : '');
            card.setAttribute('data-wid', id);
            // Staggered entrance (slide-in from the right)
            card.style.animationDelay = (idx * 0.06) + 's';

            var thumb = document.createElement('div');
            thumb.className = 'switcher-thumb';
            var iframe = document.createElement('iframe');
            // Dev sandbox has no backend — always thumbnail about:blank mock
            var isDev = window.__DESKTOP_THEME_VERSION__ &&
                        window.__DESKTOP_THEME_VERSION__.indexOf('dev') !== -1;
            iframe.src = (!isDev && w.url && w.url.indexOf('about:') !== 0) ? w.url : 'about:blank';
            iframe.setAttribute('scrolling', 'no');
            iframe.addEventListener('load', function() {
                maybeInjectMock(iframe, w.title, w.url);
            });
            thumb.appendChild(iframe);
            card.appendChild(thumb);

            var meta = document.createElement('div');
            meta.className = 'switcher-meta';
            meta.innerHTML =
                '<span class="switcher-name">' + (w.title || id) + '</span>' +
                '<button class="switcher-kill" title="' + (_('Close') || 'Close') + '">✕</button>';
            card.appendChild(meta);

            // Tap card → switch to that window
            card.addEventListener('click', function(e) {
                if (e.target.classList.contains('switcher-kill')) return;
                closeSwitcher();
                if (window.WM && typeof WM.focus === 'function') WM.focus(id);
            });
            // ✕ → close window, re-render
            card.querySelector('.switcher-kill').addEventListener('click', function(e) {
                e.stopPropagation();
                if (window.WM) WM.close(id);
                renderCards();
            });

            scrollEl.appendChild(card);
        });
    }

    function openSwitcher() {
        buildSwitcher();
        renderCards();
        switcher.style.display = '';
        document.documentElement.classList.add('switcher-open');
        // Snap to the active card once layout settles
        setTimeout(function() {
            var active = scrollEl.querySelector('.switcher-card.active');
            if (active) active.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
            updateParallax();
        }, 60);
    }

    function closeSwitcher() {
        if (!switcher || switcher.style.display === 'none') return;
        switcher.classList.add('switcher-closing');
        setTimeout(function() {
            switcher.style.display = 'none';
            switcher.classList.remove('switcher-closing');
            scrollEl.innerHTML = '';   // destroy thumbnails (release iframes)
            document.documentElement.classList.remove('switcher-open');
        }, 170);
    }

    // ===== Taskbar button + app-dot area open the switcher =====
    function toggleSwitcher() {
        if (switcher && switcher.style.display !== 'none') closeSwitcher();
        else openSwitcher();
    }
    if (btn) {
        btn.addEventListener('click', toggleSwitcher);
    }
    var winArea = document.getElementById('taskbar-windows');
    if (winArea) {
        winArea.addEventListener('click', toggleSwitcher);
    }

    // Parallax on scroll (registered after buildSwitcher creates scrollEl)
    var origBuild = buildSwitcher;
    buildSwitcher = function() {
        origBuild();
        if (scrollEl && !scrollEl.__parallaxBound) {
            scrollEl.addEventListener('scroll', onScroll, { passive: true });
            scrollEl.__parallaxBound = true;
        }
    };

    // Android back / Escape closes the switcher first
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && switcher && switcher.style.display !== 'none') {
            e.preventDefault();
            closeSwitcher();
        }
    });

    DESKTOP.mobile = { openSwitcher: openSwitcher, closeSwitcher: closeSwitcher };
})();
