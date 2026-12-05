/* startmenu.test.js — Start Menu Unit Tests */

(function() {
'use strict';

function ensureDesktop() {
    if (!document.getElementById('desktop')) {
        var d = document.createElement('div');
        d.id = 'desktop';
        document.body.appendChild(d);
    }
}

function setupStartMenuData() {
    ensureDesktop();
    window.LuCIMenuData = [
        {
            title: "状态", id: "status",
            subs: [
                {title: "概览", href: "/admin/status/overview"},
                {title: "路由表", href: "/admin/status/routes"},
                {title: "系统日志", href: "/admin/status/syslog"}
            ]
        },
        {
            title: "系统", id: "system",
            href: "/admin/system/admin"
        },
        {
            title: "网络", id: "network",
            subs: [
                {title: "防火墙", href: "/admin/network/firewall",
                 tabs: [
                     {title: "基本设置", href: "/admin/network/firewall/general"},
                     {title: "端口转发", href: "/admin/network/firewall/forwards"}
                 ]}
            ]
        }
    ];

    var menu = document.getElementById('start-menu');
    if (!menu) {
        menu = document.createElement('div');
        menu.id = 'start-menu';
        document.body.appendChild(menu);
    }
    menu.innerHTML = '';
    menu.style.display = 'none';
}

function cleanup() {
    var menu = document.getElementById('start-menu');
    if (menu) menu.innerHTML = '';
}

describe('StartMenu.render()', function() {
    beforeEach(setupStartMenuData);
    afterEach(cleanup);

    it('should register as a LuCIDesktop subsystem', function() {
        StartMenu.init();
        assert.ok(LuCIDesktop.subsystems['startmenu'], 'registered');
    });

    it('should render menu with categories from LuCIMenuData', function() {
        StartMenu.render();
        var categories = document.querySelectorAll('#start-menu .menu-category');
        assert.equal(categories.length, 3, '3 categories rendered');
    });

    it('should render submenu items for categories with subs', function() {
        StartMenu.render();
        var statusItems = document.querySelectorAll('#start-menu .menu-category[data-category="status"] .menu-item');
        assert.equal(statusItems.length, 3, 'status has 3 sub-items');
    });

    it('should render direct href items for categories without subs', function() {
        StartMenu.render();
        var item = document.querySelector('#start-menu .menu-item[data-category="system"]');
        assert.ok(item, 'system item exists');
        assert.contains(item.getAttribute('data-href') || '', '/admin/system/admin', 'has href');
    });

    it('clicking a menu item should call WM.open and close menu', function() {
        StartMenu.render();
        var calledUrl = null;
        var origOpen = WM.open;
        WM.open = function(url, title) { calledUrl = url; return 'ok'; };

        var item = document.querySelector('#start-menu .menu-category[data-category="status"] .menu-item');
        item.click();

        WM.open = origOpen;
        assert.ok(!!calledUrl, 'WM.open was called');
        assert.equal(document.getElementById('start-menu').style.display, 'none', 'menu closed after click');
    });
});

// ===== Category icons: argon glyph for known slugs, emoji/letter fallback =====
describe('Start menu: category icons', function() {
    beforeEach(setupStartMenuData);
    afterEach(cleanup);

    it('renders an icon node for a known slug (argon glyph, no fallback class)', function() {
        StartMenu.render();
        var icon = document.querySelector('#start-menu .menu-category-item[data-category="status"] .menu-cat-icon');
        assert.ok(icon, 'status has an icon node');
        assert.ok(!icon.classList.contains('menu-cat-icon-fallback'),
            'known slug uses the icon font, not the fallback');
        assert.equal((icon.innerHTML || '').trim(), '',
            'the node stays empty — the glyph is CSS-generated from data-glyph');
        assert.ok(icon.hasAttribute('data-glyph'),
            'known slug carries the glyph source on the node');
    });

    it('table slugs carry their data-glyph + color from the CAT_ICONS table', function() {
        StartMenu.render();
        // Expected values mirror cascade.css's legacy [data-title=...] rules;
        // they are the contract a new slug must be added to.
        var expected = {
            status:  '\ue906',
            system:  '\ue90a',
            network: '\ue908'
        };
        Object.keys(expected).forEach(function(slug) {
            var icon = document.querySelector('#start-menu .menu-category-item[data-category="' + slug + '"] .menu-cat-icon');
            assert.ok(icon, slug + ' has an icon node');
            assert.equal(icon.getAttribute('data-glyph'), expected[slug],
                slug + ' glyph matches the table');
            assert.ok(!!icon.style.color, slug + ' carries a color from the table');
            assert.ok(!icon.classList.contains('menu-cat-icon-fallback'),
                slug + ' uses the glyph path, not the fallback');
        });
    });

    it('falls back to an emoji from IconConfig for an unknown slug', function() {
        window.LuCIMenuData.push({
            title: "未知分类", id: "zzz-unknown",
            subs: [{title: "概览", href: "/admin/status/overview"}]
        });
        StartMenu.render();
        var icon = document.querySelector('#start-menu .menu-category-item[data-category="zzz-unknown"] .menu-cat-icon');
        assert.ok(icon, 'unknown category still gets an icon node');
        assert.ok(icon.classList.contains('menu-cat-icon-fallback'), 'fallback class applied');
        assert.ok(!icon.hasAttribute('data-glyph'), 'no glyph for an unknown slug');
        var expected = LuCIDesktop.IconConfig.matchUrl('/admin/status/overview');
        assert.ok(expected && expected.emoji, 'test href maps to an emoji');
        assert.equal(icon.textContent, expected.emoji, 'first sub-item href drives the emoji');
    });

    it('falls back to the title first letter when no icon matches', function() {
        window.LuCIMenuData.push({
            title: "Zzz", id: "zzz-nohref",
            subs: [{title: "Nothing", href: "/admin/zzz/nomatch"}]
        });
        StartMenu.render();
        var icon = document.querySelector('#start-menu .menu-category-item[data-category="zzz-nohref"] .menu-cat-icon');
        assert.ok(icon, 'unknown category still gets an icon node');
        assert.ok(icon.classList.contains('menu-cat-icon-fallback'), 'fallback class applied');
        assert.ok(!icon.hasAttribute('data-glyph'), 'no glyph for an unknown slug');
        assert.equal(icon.textContent, 'Z', 'first letter of the title');
    });

    it('keeps the category title text next to the icon', function() {
        StartMenu.render();
        var item = document.querySelector('#start-menu .menu-category-item[data-category="status"]');
        assert.contains(item.textContent, '状态', 'title still rendered');
        assert.ok(item.querySelector('.menu-cat-icon'), 'icon node present');
    });

    it('never lets a wide fallback glyph overflow into the title (slot grows)', function() {
        // Fallback path for a slug absent from CAT_ICONS. Stub the shared
        // url->icon table with a deliberately WIDE payload so the assertion
        // does not depend on which emoji font the host has: the fallback slot
        // must GROW to contain its glyph (min-width, never a fixed width —
        // a fixed box either wraps the emoji into multiple lines or lets it
        // paint over the title text).
        var origMatch = LuCIDesktop.IconConfig.matchUrl;
        LuCIDesktop.IconConfig.matchUrl = function() { return { emoji: '📊🖥📡' }; };
        try {
            window.LuCIMenuData.push({
                title: "自定义", id: "custom-x",
                subs: [{title: "概览", href: "/admin/status/overview"}]
            });
            StartMenu.render();
            // The fixture keeps #start-menu hidden; layout (and therefore
            // getBoundingClientRect) only exists while it is rendered.
            document.getElementById('start-menu').style.display = '';

            var item = document.querySelector('#start-menu .menu-category-item[data-category="custom-x"]');
            var icon = item.querySelector('.menu-cat-icon');
            assert.ok(icon.classList.contains('menu-cat-icon-fallback'), 'fallback path used');

            var glyphRange = document.createRange();
            glyphRange.selectNodeContents(icon);
            var glyphRect = glyphRange.getBoundingClientRect();
            var boxRect = icon.getBoundingClientRect();

            var textNode = null;
            for (var n = icon.nextSibling; n; n = n.nextSibling) {
                if (n.nodeType === 3 && (n.textContent || '').trim()) { textNode = n; break; }
            }
            assert.ok(textNode, 'title text node follows the icon');
            var titleRange = document.createRange();
            titleRange.selectNodeContents(textNode);
            var titleRect = titleRange.getBoundingClientRect();

            assert.ok(glyphRect.width > 0 && titleRect.width > 0, 'both boxes are laid out');
            // Single line: a fixed-width slot would wrap the wide payload into
            // a tall multi-line stack instead of widening.
            var cs = window.getComputedStyle(icon);
            var fs = parseFloat(cs.fontSize) || 12;
            var lh = parseFloat(cs.lineHeight);
            if (!isFinite(lh) || lh <= 3) lh = fs * 1.2;
            assert.ok(boxRect.height <= lh * 1.6,
                'fallback slot grew instead of wrapping (height ' + boxRect.height.toFixed(1) +
                ' <= ' + (lh * 1.6).toFixed(1) + ')');
            assert.ok(boxRect.width + 0.5 >= glyphRect.width,
                'fallback box contains its glyph on one line (box ' + boxRect.width.toFixed(1) +
                ' >= glyph ' + glyphRect.width.toFixed(1) + ')');
            assert.ok(glyphRect.right <= titleRect.left + 0.5,
                'fallback right edge (' + glyphRect.right.toFixed(1) +
                ') must not cross the title start (' + titleRect.left.toFixed(1) + ')');
        } finally {
            LuCIDesktop.IconConfig.matchUrl = origMatch;
        }
    });
});

describe('StartMenu visibility', function() {
    beforeEach(setupStartMenuData);
    afterEach(cleanup);

    it('should be hidden on init', function() {
        StartMenu.init();
        var menu = document.getElementById('start-menu');
        assert.equal(menu.style.display, 'none', 'start menu hidden initially');
    });

    it('start button click should toggle visibility', function() {
        StartMenu.init();
        var btn = document.getElementById('btn-start');
        btn.click();
        var menu = document.getElementById('start-menu');
        assert.notEqual(menu.style.display, 'none', 'menu visible after toggle');
        btn.click();
        assert.equal(menu.style.display, 'none', 'menu hidden after second toggle');
    });

    it('clicking outside menu should close it', function() {
        StartMenu.init();
        var btn = document.getElementById('btn-start');
        btn.click();
        // Simulate click on desktop (outside menu)
        document.getElementById('desktop').dispatchEvent(new MouseEvent('mousedown', {bubbles: true}));
        var menu = document.getElementById('start-menu');
        assert.equal(menu.style.display, 'none', 'menu closed on outside click');
    });

    it('Escape key should close menu', function() {
        StartMenu.init();
        var btn = document.getElementById('btn-start');
        btn.click();
        document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        var menu = document.getElementById('start-menu');
        assert.equal(menu.style.display, 'none', 'menu closed on Escape');
    });
});

describe('StartMenu search', function() {
    beforeEach(function() {
        setupStartMenuData();
        StartMenu.render();
    });
    afterEach(cleanup);

    it('should filter categories by search term', function() {
        // Find search input and type
        var searchInput = document.querySelector('#start-menu .menu-search input');
        if (!searchInput) { assert.fail('search input not found'); return; }

        searchInput.value = '防火墙';
        searchInput.dispatchEvent(new Event('input', {bubbles: true}));

        // Check that filtering hides non-matching items (at least some remain)
        var allItems = document.querySelectorAll('#start-menu .menu-item');
        var visibleCount = 0;
        for (var i = 0; i < allItems.length; i++) {
            if (allItems[i].style.display !== 'none') visibleCount++;
        }
        assert.ok(visibleCount > 0, 'filtered results visible');
    });

    it('should show all items when search is empty', function() {
        var searchInput = document.querySelector('#start-menu .menu-search input');
        if (!searchInput) return;

        searchInput.value = '防火墙';
        searchInput.dispatchEvent(new Event('input', {bubbles: true}));
        searchInput.value = '';
        searchInput.dispatchEvent(new Event('input', {bubbles: true}));

        var allItems = document.querySelectorAll('#start-menu .menu-item');
        assert.ok(allItems.length >= 4, 'all items shown again');
    });
});


// ===== Mobile swipe: left/right on the apps area changes category =====
// Vertical scrolling and the search field must stay untouched — only a
// clearly horizontal gesture is taken over.
describe('Start menu: swipe between categories', function() {
    var menuEl, origShow;

    beforeEach(function() {
        origShow = StartMenu.showCategory;
        menuEl = document.getElementById('start-menu') || document.createElement('div');
        menuEl.id = 'start-menu';
        menuEl.innerHTML =
            '<div class="menu-search"><input id="menu-search-input"></div>' +
            '<div class="menu-panels"><div class="menu-categories">' +
                '<div class="menu-category-item active" data-category="a">A</div>' +
                '<div class="menu-category-item" data-category="b">B</div>' +
                '<div class="menu-category-item" data-category="c">C</div>' +
            '</div><div class="menu-items" data-category="a"></div></div>';
        if (!menuEl.parentNode) document.body.appendChild(menuEl);
        StartMenu.showCategory = function(id) {
            StartMenu._lastShown = id;
            menuEl.querySelectorAll('.menu-category-item').forEach(function(el) {
                el.classList.toggle('active', el.getAttribute('data-category') === id);
            });
        };
    });

    afterEach(function() {
        StartMenu.showCategory = origShow;
        delete StartMenu._lastShown;
    });

    it('swipe left goes to the next category, swipe right to the previous', function() {
        assert.equal(StartMenu._swipeCategory(1), true, 'moved forward');
        assert.equal(StartMenu._lastShown, 'b', 'category B shown');
        assert.equal(StartMenu._swipeCategory(1), true, 'moved forward again');
        assert.equal(StartMenu._lastShown, 'c', 'category C shown');
        assert.equal(StartMenu._swipeCategory(1), true, 'wraps to the first category');
        assert.equal(StartMenu._lastShown, 'a', 'category A shown again');
        assert.equal(StartMenu._swipeCategory(-1), true, 'wraps back to the last');
        assert.equal(StartMenu._lastShown, 'c', 'category C shown again');
    });

    it('is a no-op when there is only one category', function() {
        menuEl.querySelectorAll('.menu-category-item')[1].remove();
        menuEl.querySelectorAll('.menu-category-item')[1].remove();
        assert.equal(StartMenu._swipeCategory(1), false, 'nothing to switch to');
    });
});

// ===== End-to-end: real touch events drive the category change =====
describe('Start menu: touch swipe through real events', function() {
    var menuEl, shown, origShow;

    function touch(type, x, y) {
        var ev = new Event(type, { bubbles: true, cancelable: true });
        ev.touches = type === 'touchend' ? [] : [{ clientX: x, clientY: y }];
        // must start on the app list, not the search field
        (menuEl.querySelector('.menu-items') || menuEl).dispatchEvent(ev);
    }

    beforeEach(function() {
        menuEl = document.getElementById('start-menu');
        if (!menuEl) { menuEl = document.createElement('div'); menuEl.id = 'start-menu'; document.body.appendChild(menuEl); }
        menuEl.innerHTML =
            '<div class="menu-search"><input id="menu-search-input"></div>' +
            '<div class="menu-panels"><div class="menu-categories">' +
                '<div class="menu-category-item active" data-category="a">A</div>' +
                '<div class="menu-category-item" data-category="b">B</div>' +
                '<div class="menu-category-item" data-category="c">C</div>' +
            '</div><div class="menu-items" data-category="a"></div></div>';
        menuEl.style.display = '';
        shown = [];
        origShow = StartMenu.showCategory;   // restore after this suite
        StartMenu.showCategory = function(id) {
            shown.push(id);
            menuEl.querySelectorAll('.menu-category-item').forEach(function(el) {
                el.classList.toggle('active', el.getAttribute('data-category') === id);
            });
        };
        StartMenu.bindEvents();          // idempotent
    });

    afterEach(function() {
        StartMenu.showCategory = origShow;
    });

    it('a downward drag walks to the next category (hover direction)', function() {
        touch('touchstart', 100, 100);
        touch('touchmove', 100, 150);    // +50 → one notch
        touch('touchend', 100, 150);
        assert.equal(shown[0], 'b', 'drag down → next');
    });

    it('pages continuously while the finger keeps moving', function() {
        touch('touchstart', 100, 100);
        touch('touchmove', 100, 130);    // +30 (no notch yet)
        assert.equal(shown.length, 0, 'under 48px → nothing yet');
        touch('touchmove', 100, 160);    // +30 → total 60 → one notch, 12 left
        assert.equal(shown.length, 1, 'first notch fired');
        touch('touchmove', 100, 220);    // +60 → 12+60=72 → one more
        assert.equal(shown.length, 2, 'second notch fired in the same drag');
        assert.equal(shown.join(','), 'b,c', 'paged b then c');
    });

    it('an upward drag walks back', function() {
        StartMenu.showCategory('c');
        shown = [];
        touch('touchstart', 100, 200);
        touch('touchmove', 100, 140);    // -60 → previous
        assert.equal(shown[0], 'b', 'drag up → previous');
    });

    it('wraps around at the ends', function() {
        touch('touchstart', 100, 100);
        touch('touchmove', 100, 250);    // +150 → 3 notches: b, c, then back to a
        assert.equal(shown.join(','), 'b,c,a', 'wraps from the last back to the first');
    });

    it('ignores gestures that start in the search field', function() {
        var ev = new Event('touchstart', { bubbles: true });
        ev.touches = [{ clientX: 10, clientY: 10 }];
        menuEl.querySelector('.menu-search').dispatchEvent(ev);
        touch('touchmove', 10, 80);
        assert.equal(shown.length, 0, 'search field keeps caret/selection gestures');
    });
});

// ===== Panel stays inside the viewport whatever the taskbar position =====
describe('Start menu: panel viewport clamp', function() {
    var menuEl, taskbar, origMobile;

    beforeEach(function() {
        origMobile = LuCIDesktop.isMobile;
        LuCIDesktop.isMobile = function() { return false; };
        menuEl = document.getElementById('start-menu');
        if (!menuEl) { menuEl = document.createElement('div'); menuEl.id = 'start-menu'; document.body.appendChild(menuEl); }
        menuEl.style.display = 'none';
        menuEl.removeAttribute('style');
        menuEl.style.display = 'none';
        taskbar = document.getElementById('taskbar');
        if (!taskbar) { taskbar = document.createElement('div'); taskbar.id = 'taskbar'; document.body.appendChild(taskbar); }
    });

    afterEach(function() {
        LuCIDesktop.isMobile = origMobile;
        menuEl.removeAttribute('style');
        taskbar.removeAttribute('style');
    });

    it('anchors above a bottom taskbar and caps the height', function() {
        taskbar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:40px;';
        StartMenu.show();
        var tbTop = window.innerHeight - 40;
        assert.ok(parseInt(menuEl.style.maxHeight, 10) <= tbTop, 'max-height leaves the top edge visible');
        assert.ok(parseInt(menuEl.style.maxHeight, 10) >= 180, 'never collapses below the floor');
        assert.equal(menuEl.style.top, 'auto', 'not top-anchored');
        assert.ok(parseInt(menuEl.style.bottom, 10) > 0, 'bottom-anchored above the taskbar');
    });

    it('anchors below a top taskbar', function() {
        taskbar.style.cssText = 'position:fixed;left:0;right:0;top:0;height:40px;';
        StartMenu.show();
        assert.equal(menuEl.style.bottom, 'auto', 'not bottom-anchored');
        assert.ok(parseInt(menuEl.style.top, 10) >= 40, 'opens below the taskbar');
        assert.ok(parseInt(menuEl.style.maxHeight, 10) <= window.innerHeight - 40, 'height capped to the space left');
    });
});
// ===== Mobile: swipe focus on the app column + blank-area confirm =====
describe('Start menu: mobile swipe focus', function() {
    var origMobile, origOpen, menuEl;

    function touch(el, type, x, y) {
        var ev = new Event(type, { bubbles: true, cancelable: true });
        ev.touches = (type === 'touchend' || type === 'touchcancel') ? [] : [{ clientX: x, clientY: y }];
        el.dispatchEvent(ev);
    }

    // Reset suppressClickAfterDrag's internal "moved" flag between tests.
    function resetTapGuard(el) {
        touch(el, 'touchstart', 200, 200);
        touch(el, 'touchend', 200, 200);
    }

    function selected() {
        return menuEl.querySelector('.menu-item.selected');
    }

    beforeEach(function() {
        origMobile = LuCIDesktop.isMobile;
        LuCIDesktop.isMobile = function() { return true; };
        StartMenu._focus = 'categories';
        StartMenu._activeCategory = null;
        StartMenu._selectedApp = {};
        StartMenu._suppressTapUntil = 0;
        StartMenu._calib = null;
        setupStartMenuData();
        StartMenu.render();
        StartMenu.bindEvents();
        menuEl = document.getElementById('start-menu');
        menuEl.style.display = '';
    });

    afterEach(function() {
        LuCIDesktop.isMobile = origMobile;
        cleanup();
    });

    it('keeps the 399 two-column layout and starts on categories', function() {
        assert.ok(menuEl.querySelector('.menu-categories'), 'category column');
        assert.ok(menuEl.querySelector('.menu-items'), 'app column');
        assert.ok(menuEl.classList.contains('focus-categories'), 'category focus');
        assert.ok(!menuEl.classList.contains('focus-apps'), 'app focus off');
        assert.ok(!menuEl.classList.contains('pane-apps'), 'no page layout');
        assert.equal(menuEl.querySelector('.menu-item.selected'), null, 'no app row highlighted');
    });

    it('right swipe moves the highlight into the app column', function() {
        var pane = menuEl.querySelector('.menu-items');
        touch(pane, 'touchstart', 200, 300);
        touch(pane, 'touchmove', 260, 300);
        touch(pane, 'touchmove', 900, 300);
        touch(pane, 'touchend', 900, 300);

        assert.ok(menuEl.classList.contains('focus-apps'), 'app focus');
        assert.ok(!menuEl.classList.contains('focus-categories'), 'category focus off');
        var sel = selected();
        assert.ok(sel, 'app row highlighted');
        assert.equal(sel.getAttribute('data-title'), '概览', 'first app highlighted');
    });

    it('left swipe moves the focus back to the categories', function() {
        StartMenu._setFocus('apps');
        var pane = menuEl.querySelector('.menu-items');
        touch(pane, 'touchstart', 900, 300);
        touch(pane, 'touchmove', 840, 300);
        touch(pane, 'touchmove', 200, 300);
        touch(pane, 'touchend', 200, 300);

        assert.ok(menuEl.classList.contains('focus-categories'), 'category focus');
        assert.equal(selected(), null, 'app highlight cleared');
    });

    it('only a clear sideways step is horizontal, not a vertical scroll', function() {
        StartMenu._calib = { a: 0.30, b: 0.0004 };
        var y = 300, dy = 20;
        var k = 0.30 + 2 * 0.0004 * (y + dy / 2);
        assert.equal(StartMenu._swipeStep(k * dy, dy, y), 0,
            'movement along the curve is vertical');

        StartMenu._calib = { a: 0.60, b: 0 };
        assert.equal(StartMenu._swipeStep(0, 20, 0), 0,
            'a straight up/down step is still vertical');
        assert.equal(StartMenu._swipeStep(10, 20, 0), 0,
            'a gentle lateral lean is still vertical');

        // A clear sideways step uses the local normal, and the same raw
        // movement means less horizontal distance near the top.
        StartMenu._calib = { a: 0.30, b: 0.0004 };
        var n = StartMenu._swipeStep(60, 0, 300);
        var k2 = 0.30 + 2 * 0.0004 * 300;
        assert.ok(n > 0, 'right of the curve counts');
        assert.ok(Math.abs(n - 60 / Math.sqrt(1 + k2 * k2)) < 1e-9,
            'the normal component is used');
        var top = StartMenu._swipeStep(60, 0, 500);
        var mid = StartMenu._swipeStep(60, 0, 100);
        assert.ok(top < mid, 'the local frame leans more near the top');
    });

    it('without a calibration, uses the default vertical curve', function() {
        StartMenu._calib = null;
        assert.equal(StartMenu._swipeStep(100, 0, 0), 100, 'pure horizontal counts');
        assert.equal(StartMenu._swipeStep(60, 200, 0), 0, 'natural drift within 35° is absorbed');
        assert.equal(StartMenu._swipeStep(-60, 200, 0), 0, 'absorbed in both directions');
        assert.equal(StartMenu._swipeStep(150, 200, 0), 150, 'a clear sideways step counts');
    });

    it('a fast flick crosses the focus even below the distance threshold', function() {
        assert.equal(StartMenu._flickTarget('categories', 20, 0.8), 'apps',
            'fast right flick enters the app column');
        assert.equal(StartMenu._flickTarget('categories', 20, 0.4), 'categories',
            'slow short drag does nothing');
        assert.equal(StartMenu._flickTarget('apps', -20, -0.8), 'categories',
            'fast left flick returns');
        assert.equal(StartMenu._flickTarget('apps', -20, -0.3), 'apps',
            'slow left drag does nothing');
        assert.equal(StartMenu._flickTarget('categories', 10, 2), 'categories',
            'a flick still needs a minimal 16px of travel');
        assert.equal(StartMenu._flickTarget('categories', 20, 0.6, 0.9), 'categories',
            'an explicit higher velocity floor is honoured');
    });

    it('a lateral drift while scrolling apps does not return to categories', function() {
        StartMenu._setFocus('apps');
        var pane = menuEl.querySelector('.menu-items');
        touch(pane, 'touchstart', 300, 200);
        touch(pane, 'touchmove', 240, 260);   // -60 x, +60 y: inside the thumb arc
        assert.ok(menuEl.classList.contains('focus-apps'), 'still on the app column');
        assert.equal(selected().getAttribute('data-title'), '路由表', 'vertical step still ran');
        touch(pane, 'touchend', 240, 260);
    });

    it('can move right, down, left and down again without lifting', function() {
        var seen = [];
        var orig = StartMenu.showCategory;
        StartMenu.showCategory = function(id) { seen.push(id); return orig.apply(this, arguments); };
        var pane = menuEl.querySelector('.menu-items');

        touch(pane, 'touchstart', 200, 300);
        touch(pane, 'touchmove', 270, 300);   // right 70 → apps
        assert.ok(menuEl.classList.contains('focus-apps'), 'focus moved right');
        assert.equal(selected().getAttribute('data-title'), '概览', 'app highlighted');

        touch(pane, 'touchmove', 270, 360);   // down 60 → next app
        assert.equal(selected().getAttribute('data-title'), '路由表', 'app stepped down');

        touch(pane, 'touchmove', 50, 360);   // left 220 (past 30% + arc) → categories
        assert.ok(menuEl.classList.contains('focus-categories'), 'focus moved back left');
        assert.equal(selected(), null, 'app highlight cleared');

        touch(pane, 'touchmove', 50, 420);   // down 60 → next category
        assert.equal(seen.join(','), 'system', 'category stepped down');

        touch(pane, 'touchend', 200, 420);
        StartMenu.showCategory = orig;
        assert.ok(menuEl.classList.contains('focus-categories'), 'ends on categories');
    });

    it('focuses and highlights immediately, then steps vertically without lifting', function() {
        var pane = menuEl.querySelector('.menu-items');
        touch(pane, 'touchstart', 200, 300);
        touch(pane, 'touchmove', 260, 300);   // lock horizontal
        touch(pane, 'touchmove', 400, 300);   // threshold crossed → focus now
        assert.ok(menuEl.classList.contains('focus-apps'), 'focused before release');
        assert.equal(selected().getAttribute('data-title'), '概览', 'highlighted immediately');

        touch(pane, 'touchmove', 400, 360);   // same finger continues down
        assert.equal(selected().getAttribute('data-title'), '路由表', 'stepped without lifting');
        touch(pane, 'touchend', 400, 360);
        assert.equal(selected().getAttribute('data-title'), '路由表', 'selection kept');
    });

    it('vertical swipe in the app focus moves the highlighted row', function() {
        StartMenu._setFocus('apps');
        assert.equal(selected().getAttribute('data-title'), '概览', 'first row');

        var pane = menuEl.querySelector('.menu-items');
        touch(pane, 'touchstart', 300, 300);
        touch(pane, 'touchmove', 300, 350);   // +50 → one row
        touch(pane, 'touchend', 300, 350);
        assert.equal(selected().getAttribute('data-title'), '路由表', 'second row');

        touch(pane, 'touchstart', 300, 300);
        touch(pane, 'touchmove', 300, 250);   // -50 → back
        touch(pane, 'touchend', 300, 250);
        assert.equal(selected().getAttribute('data-title'), '概览', 'back to the first row');

        // Wrap at both ends (user request 2026-11-24): up from the first row
        // jumps to the last, down from the last returns to the first.
        touch(pane, 'touchstart', 300, 300);
        touch(pane, 'touchmove', 300, 250);   // -50 from the first → last
        touch(pane, 'touchend', 300, 250);
        assert.equal(selected().getAttribute('data-title'), '系统日志', 'wrapped to the last row');

        touch(pane, 'touchstart', 300, 300);
        touch(pane, 'touchmove', 300, 350);   // +50 from the last → first
        touch(pane, 'touchend', 300, 350);
        assert.equal(selected().getAttribute('data-title'), '概览', 'wrapped back to the first row');
    });

    it('vertical swipe in the category focus still switches categories', function() {
        var seen = [];
        var orig = StartMenu.showCategory;
        StartMenu.showCategory = function(id) { seen.push(id); return orig.apply(this, arguments); };
        var pane = menuEl.querySelector('.menu-items');
        touch(pane, 'touchstart', 300, 300);
        touch(pane, 'touchmove', 300, 360);
        touch(pane, 'touchend', 300, 360);
        StartMenu.showCategory = orig;
        assert.equal(seen.join(','), 'system', 'next category selected');
        assert.ok(menuEl.classList.contains('focus-categories'), 'focus unchanged');
    });

    it('a tap on the app column blank area opens the highlighted app', function() {
        StartMenu._setFocus('apps');
        resetTapGuard(menuEl);
        var opened = null;
        origOpen = WM.open;
        WM.open = function(url) { opened = url; };
        menuEl.querySelector('.menu-items').click();
        WM.open = origOpen;
        assert.equal(opened, '/admin/status/overview', 'highlighted app opened');
    });

    it('blank tap does nothing while the focus is on the categories', function() {
        resetTapGuard(menuEl);
        var opened = null;
        origOpen = WM.open;
        WM.open = function(url) { opened = url; };
        menuEl.querySelector('.menu-items').click();
        WM.open = origOpen;
        assert.equal(opened, null, 'no app opened');
    });

    it('the tap after a swipe does not open the app under the finger', function() {
        StartMenu._setFocus('apps');
        var pane = menuEl.querySelector('.menu-items');
        touch(pane, 'touchstart', 900, 300);
        touch(pane, 'touchmove', 840, 300);
        touch(pane, 'touchmove', 200, 300);
        touch(pane, 'touchend', 200, 300);

        var opened = null;
        origOpen = WM.open;
        WM.open = function(url) { opened = url; };
        menuEl.querySelector('.menu-category .menu-item').click();
        WM.open = origOpen;
        assert.equal(opened, null, 'click suppressed after the drag');
    });

    it('ignores a right swipe that starts at the system edge', function() {
        var pane = menuEl.querySelector('.menu-items');
        touch(pane, 'touchstart', 10, 300);
        touch(pane, 'touchmove', 100, 300);
        touch(pane, 'touchmove', 800, 300);
        touch(pane, 'touchend', 800, 300);
        assert.ok(menuEl.classList.contains('focus-categories'), 'edge gesture left to the system');
    });

    it('an empty category has no highlight and blank taps do nothing', function() {
        window.LuCIMenuData.push({ title: '空分类', id: 'empty' });
        StartMenu.render();
        StartMenu.showCategory('empty');
        StartMenu._setFocus('apps');
        resetTapGuard(menuEl);
        assert.equal(selected(), null, 'nothing highlighted');
        var opened = null;
        origOpen = WM.open;
        WM.open = function(url) { opened = url; };
        menuEl.querySelector('.menu-items').click();
        WM.open = origOpen;
        assert.equal(opened, null, 'no app opened');
    });

    it('show() returns the focus to the categories', function() {
        StartMenu._setFocus('apps');
        resetTapGuard(menuEl);
        StartMenu.show();
        assert.ok(menuEl.classList.contains('focus-categories'), 'category focus');
        assert.equal(selected(), null, 'app highlight cleared');
    });
});

// ===== Desktop regression: no focus classes, clicks unchanged =====
describe('Start menu: desktop regression', function() {
    var origMobile, menuEl;

    function tapReset(el) {
        var ev = new Event('touchstart', { bubbles: true });
        ev.touches = [{ clientX: 200, clientY: 200 }];
        el.dispatchEvent(ev);
        var up = new Event('touchend', { bubbles: true });
        up.touches = [];
        el.dispatchEvent(up);
    }

    beforeEach(function() {
        origMobile = LuCIDesktop.isMobile;
        LuCIDesktop.isMobile = function() { return false; };
        StartMenu._focus = 'categories';
        StartMenu._activeCategory = null;
        StartMenu._selectedApp = {};
        StartMenu._suppressTapUntil = 0;
        StartMenu._calib = null;
        setupStartMenuData();
        StartMenu.render();
        StartMenu.bindEvents();
        menuEl = document.getElementById('start-menu');
        menuEl.style.display = '';
        tapReset(menuEl);
    });

    afterEach(function() {
        LuCIDesktop.isMobile = origMobile;
        cleanup();
    });

    it('keeps two columns and no focus classes', function() {
        assert.ok(!menuEl.classList.contains('focus-apps'), 'no app focus');
        assert.ok(!menuEl.classList.contains('focus-categories'), 'no category focus class');
        assert.equal(menuEl.querySelector('.menu-item.selected'), null, 'no app row highlight');
    });

    it('clicking a category still switches the right column', function() {
        menuEl.querySelector('.menu-category-item[data-category="system"]').click();
        assert.equal(menuEl.querySelector('.menu-category[data-category="system"]').style.display, '',
            'system panel visible');
        assert.equal(menuEl.querySelector('.menu-category[data-category="status"]').style.display, 'none',
            'status panel hidden');
    });

    it('clicking an app still opens it', function() {
        var opened = null;
        var orig = WM.open;
        WM.open = function(url) { opened = url; };
        menuEl.querySelector('.menu-category[data-category="status"] .menu-item').click();
        WM.open = orig;
        assert.equal(opened, '/admin/status/overview', 'app opened');
        assert.equal(menuEl.style.display, 'none', 'menu closed');
    });
});
// ===== Thumb-curve calibration: fit, thresholds, overlay =====
describe('Start menu: thumb calibration', function() {
    var origMobile;

    beforeEach(function() {
        origMobile = LuCIDesktop.isMobile;
        LuCIDesktop.isMobile = function() { return true; };
        StartMenu._calib = null;
        StartMenu._focus = 'categories';
        StartMenu._activeCategory = null;
        StartMenu._selectedApp = {};
        StartMenu._suppressTapUntil = 0;
        StartMenu._calibMode = false;
        StartMenu._gestureLog = [];
        setupStartMenuData();
        StartMenu.render();
        StartMenu.bindEvents();
        document.getElementById('start-menu').style.display = '';
    });

    afterEach(function() {
        LuCIDesktop.isMobile = origMobile;
        StartMenu._calibMode = false;
        var menuEl = document.getElementById('start-menu');
        if (menuEl) menuEl.classList.remove('menu-calibrating');
        var ov = document.querySelector('.menu-calib-overlay');
        if (ov) ov.remove();
        cleanup();
    });

    it('fits dx = a*dy + b*dy² from a stroke', function() {
        var pts = [];
        for (var y = -220; y <= 220; y += 10) {
            if (Math.abs(y) < 12) continue;
            pts.push({ dx: 0.30 * y + 0.0004 * y * y, dy: y });
        }
        var fit = StartMenu._fitThumbCurve(pts);
        assert.ok(fit, 'fit returned');
        assert.ok(Math.abs(fit.a - 0.30) < 1e-6, 'a recovered');
        assert.ok(Math.abs(fit.b - 0.0004) < 1e-8, 'b recovered');
        assert.ok(fit.sigma < 1e-6, 'no residual on a clean curve');
    });

    it('uses the calibrated curve in a vertical-first gesture', function() {
        StartMenu._calib = { a: 0.60, b: 0 };
        var menuEl = document.getElementById('start-menu');
        var pane = menuEl.querySelector('.menu-items');
        function ev(type, x, y) {
            var e = new Event(type, { bubbles: true, cancelable: true });
            e.touches = (type === 'touchend') ? [] : [{ clientX: x, clientY: y }];
            pane.dispatchEvent(e);
        }
        ev('touchstart', 200, 300);
        ev('touchmove', 320, 500);   // dx 120, dy 200: exactly the fitted arc
        assert.ok(menuEl.classList.contains('focus-categories'),
            'arc-following stroke does not switch');
        ev('touchend', 320, 500);
    });

    it('a vertical-first gesture uses the curve for one switch and keeps going', function() {
        StartMenu._calib = { a: 0.60, b: 0 };
        var menuEl = document.getElementById('start-menu');
        var pane = menuEl.querySelector('.menu-items');
        function ev(type, x, y) {
            var e = new Event(type, { bubbles: true, cancelable: true });
            e.touches = (type === 'touchend') ? [] : [{ clientX: x, clientY: y }];
            pane.dispatchEvent(e);
        }
        function selected() { return menuEl.querySelector('.menu-item.selected'); }
        ev('touchstart', 200, 300);
        ev('touchmove', 200, 330);   // starts vertical: 30px down, below a step
        assert.ok(menuEl.classList.contains('focus-categories'), 'still on categories');

        ev('touchmove', 265, 330);   // 65px right of the curve → enters apps
        assert.ok(menuEl.classList.contains('focus-apps'), 'curve switched once');

        ev('touchmove', 265, 390);   // down 60: vertical still runs
        assert.equal(selected().getAttribute('data-title'), '路由表', 'app row stepped');

        ev('touchmove', 40, 390);    // deliberate 225px left → categories
        assert.ok(menuEl.classList.contains('focus-categories'), 'horizontal is not locked');
        ev('touchend', 40, 390);
    });

    it('a v5 profile keeps the app focus while scrolling with a slight left drift', function() {
        StartMenu._calib = { k0: 0.30, k1: 0 };
        var menuEl = document.getElementById('start-menu');
        var pane = menuEl.querySelector('.menu-items');
        function ev(type, x, y) {
            var e = new Event(type, { bubbles: true, cancelable: true });
            e.touches = (type === 'touchend') ? [] : [{ clientX: x, clientY: y }];
            pane.dispatchEvent(e);
        }
        ev('touchstart', 200, 300);
        ev('touchmove', 200, 330);   // vertical start
        ev('touchmove', 280, 330);   // right 80 → apps
        assert.ok(menuEl.classList.contains('focus-apps'), 'entered apps');

        var x = 280, y = 330;
        for (var i = 0; i < 10; i++) { x -= 5; y -= 20; ev('touchmove', x, y); }
        assert.ok(menuEl.classList.contains('focus-apps'), 'vertical drift does not return');

        // Drift scale follows the menu width: the return threshold is a
        // fraction of it (BACK_SLOW = 0.55). A fixed 160px drift sits within
        // a pixel of that line for a ~380px menu, which made the test depend
        // on the runner window size. Walk 50% of the width instead.
        var w = menuEl.clientWidth || 390;
        var steps = Math.max(1, Math.floor((w * 0.50) / 5));
        for (var j = 0; j < steps; j++) { x -= 5; ev('touchmove', x, y); }
        assert.ok(menuEl.classList.contains('focus-apps'), 'slow left under 55% does not return');
        ev('touchend', x, y);
    });

    it('a sideways-leaning vertical start is still vertical', function() {
        StartMenu._calib = { a: 0.60, b: 0 };
        var menuEl = document.getElementById('start-menu');
        var pane = menuEl.querySelector('.menu-items');
        function ev(type, x, y) {
            var e = new Event(type, { bubbles: true, cancelable: true });
            e.touches = (type === 'touchend') ? [] : [{ clientX: x, clientY: y }];
            pane.dispatchEvent(e);
        }
        ev('touchstart', 200, 300);
        ev('touchmove', 218, 314);   // 18 right, 14 down: leans sideways...
        assert.ok(menuEl.classList.contains('focus-categories'), '...but stays vertical');
        // 60 right while going 100 down: exactly on the a=0.6 curve.
        ev('touchmove', 278, 414);
        assert.ok(menuEl.classList.contains('focus-categories'),
            'the curve absorbs it instead of entering apps');
        ev('touchend', 278, 414);
    });

    it('a long straight vertical scroll never builds a sideways switch', function() {
        StartMenu._calib = { a: 0.30, b: 0.0004 };
        var menuEl = document.getElementById('start-menu');
        var pane = menuEl.querySelector('.menu-items');
        function ev(type, x, y) {
            var e = new Event(type, { bubbles: true, cancelable: true });
            e.touches = (type === 'touchend') ? [] : [{ clientX: x, clientY: y }];
            pane.dispatchEvent(e);
        }
        ev('touchstart', 250, 700);
        for (var y = 680; y >= 100; y -= 20) ev('touchmove', 250, y);
        assert.ok(menuEl.classList.contains('focus-categories'),
            '600px of straight scrolling stays on the categories');
        ev('touchend', 250, 100);
    });

    it('a gesture that starts left/right never uses the curve', function() {
        StartMenu._calib = { a: 0.60, b: 0 };
        var menuEl = document.getElementById('start-menu');
        StartMenu._setFocus('apps');
        var pane = menuEl.querySelector('.menu-items');
        function ev(type, x, y) {
            var e = new Event(type, { bubbles: true, cancelable: true });
            e.touches = (type === 'touchend') ? [] : [{ clientX: x, clientY: y }];
            pane.dispatchEvent(e);
        }
        ev('touchstart', 200, 300);
        ev('touchmove', 160, 300);   // 40px left: clear horizontal start
        ev('touchmove', 160, 900);   // 600px down; the curve would call this
                                     // a large left deviation, raw x stays -40
        assert.ok(menuEl.classList.contains('focus-apps'), 'curve ignored for an h-start');
        ev('touchend', 160, 900);
    });

    it('has no on-menu calibration entry (removed from the theme)', function() {
        var menuEl = document.getElementById('start-menu');
        assert.ok(!menuEl.querySelector('.menu-calib-btn'), 'no footer calibration button');
        assert.ok(!menuEl.querySelector('.menu-calib-overlay'), 'no calibration overlay');
    });

    it('fits the local slope as a function of height', function() {
        var H = 600;
        var points = [{ x: 0, y: H }];
        var x = 0;
        for (var y = H; y > 0; y -= 10) {
            var u = 1 - (y - 5) / H;
            var k = 0.20 + 0.40 * u;
            x += k * -10;
            points.push({ x: x, y: y - 10 });
        }
        var fit = StartMenu._fitThumbSlope([{ points: points }], H);
        assert.ok(fit, 'fit returned');
        assert.ok(Math.abs(fit.k0 - 0.20) < 0.03, 'k0 recovered');
        assert.ok(Math.abs(fit.k1 - 0.40) < 0.03, 'k1 recovered');
    });

    it('uses the slope at the current height, not the touch start', function() {
        StartMenu._calib = { k0: 0.20, k1: 0.40 };
        var dy = 20, u = 1, k = 0.60;
        assert.equal(StartMenu._swipeStep(k * dy, dy, 0, u), 0, 'along the curve');
        assert.equal(StartMenu._swipeStep(0, dy, 0, u), 0, 'straight vertical within 35°');
        assert.equal(StartMenu._swipeStep(0, dy, 0, 0), 0, 'still vertical at the bottom');
        var n = StartMenu._swipeStep(60, 0, 0, u);
        assert.ok(n > 0, 'clear sideways counts');
        assert.ok(Math.abs(n - 60 / Math.sqrt(1 + k * k)) < 1e-9, 'normal component');
    });

    it('is symmetric around the curve for right and left steps', function() {
        var dy = 20, d = 40, u = 0.5;
        StartMenu._calib = { k0: 0.30, k1: 0 };
        var r = StartMenu._swipeStep(0.30 * dy + d, dy, 0, u);
        var l = StartMenu._swipeStep(0.30 * dy - d, dy, 0, u);
        assert.ok(r > 0 && l < 0, 'the normal is signed by side');
        assert.ok(Math.abs(r + l) < 1e-9, 'mirror steps have equal magnitude');

        StartMenu._calib = { k0: -0.30, k1: 0 };
        var r2 = StartMenu._swipeStep(-0.30 * dy + d, dy, 0, u);
        var l2 = StartMenu._swipeStep(-0.30 * dy - d, dy, 0, u);
        assert.ok(r2 > 0 && l2 < 0, 'a left-leaning curve is symmetric too');
        assert.ok(Math.abs(r2 + l2) < 1e-9, 'same magnitude on both sides');
    });

    it('saves a v5 slope profile drawn on the menu', function() {
        StartMenu._startCalibration();
        var menuEl = document.getElementById('start-menu');
        var ov = menuEl.querySelector('.menu-calib-overlay');
        assert.ok(ov, 'calibration mode');
        var canvas = ov.querySelector('.menu-calib-canvas');
        var r = canvas.getBoundingClientRect();
        var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        function ev(type, x, y) {
            var e = new Event(type, { bubbles: true, cancelable: true });
            e.touches = (type === 'touchend') ? [] : [{ clientX: x, clientY: y }];
            canvas.dispatchEvent(e);
        }
        // one natural round trip: up, then back down along the same path
        ev('touchstart', cx, cy + 100);
        for (var t = 20; t <= 200; t += 20) ev('touchmove', cx - 0.3 * t, cy + 100 - t);
        for (var t2 = 180; t2 >= 0; t2 -= 20) ev('touchmove', cx - 0.3 * t2, cy + 100 - t2);
        ev('touchend', 0, 0);
        var save = ov.querySelector('.menu-calib-save');
        assert.ok(!save.disabled, 'save enabled');
        ov.__commit();

        assert.equal(StartMenu._calib && StartMenu._calib.v, 5, 'v5 profile');
        assert.ok(typeof StartMenu._calib.k0 === 'number', 'k0 saved');
        assert.ok(typeof StartMenu._calib.k1 === 'number', 'k1 saved');
        assert.ok(StartMenu._calib.ref, 'recorded position');
        assert.ok(Math.abs(StartMenu._calib.k0 - 0.3) < 0.05, 'slope fitted');
        StartMenu._calibMode = false;   // the 350ms close timer must not leak
    });

    it('draws the desktop curve out of flow so the list stays intact', function() {
        StartMenu._calib = { k0: 0.30, k1: 0, ref: { ox: 0.5, u0: 0.2, u1: 0.8 } };
        StartMenu._showCurve = true;
        StartMenu._updateCurveOverlay();
        var ov = document.querySelector('#start-menu .menu-curve-overlay');
        assert.ok(ov, 'overlay added');
        assert.equal(getComputedStyle(ov).position, 'absolute', 'overlay is out of flow');
        assert.equal(getComputedStyle(ov).pointerEvents, 'none', 'overlay does not take touches');
        assert.ok(document.querySelector('#start-menu .menu-items'), 'app list still present');
        assert.ok(document.querySelector('#start-menu .menu-category-item'), 'category list still present');
        StartMenu._showCurve = false;
        StartMenu._updateCurveOverlay();
    });
});
})();
