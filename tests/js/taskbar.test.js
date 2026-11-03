/* taskbar.test.js — Taskbar Unit Tests */

(function() {
'use strict';

function setupTaskbarDOM() {
    var tb = document.getElementById('taskbar');
    if (!tb) {
        tb = document.createElement('div');
        tb.id = 'taskbar';
        tb.innerHTML =
            '<div id="taskbar-start"><button id="btn-start">●</button></div>' +
            '<div id="taskbar-windows"></div>' +
            '<div id="taskbar-tray"><span id="taskbar-clock"></span></div>';
        document.body.appendChild(tb);
    }
}

function cleanup() {
    var tb = document.getElementById('taskbar');
    if (tb) tb.querySelector('#taskbar-windows').innerHTML = '';
}

// Pin the mobile/desktop verdict for tray-placement assertions: the test
// viewport is narrow, but these cases describe the desktop shell (and one
// describes the phone shell). LuCIDesktop.isMobile() is the theme's single
// source of truth, so stubbing it is the honest seam.
function withLayout(mobile, fn) {
    var orig = window.LuCIDesktop.isMobile;
    window.LuCIDesktop.isMobile = function() { return mobile; };
    try { fn(); } finally { window.LuCIDesktop.isMobile = orig; }
}

describe('Taskbar.init()', function() {
    it('should register as a LuCIDesktop subsystem', function() {
        setupTaskbarDOM();
        Taskbar.init();
        assert.ok(LuCIDesktop.subsystems['taskbar'], 'registered');
    });

    it('should start clock update interval', function() {
        setupTaskbarDOM();
        Taskbar.init();
        var clock = document.getElementById('taskbar-clock');
        assert.ok(clock.textContent.length > 0, 'clock has initial value');
    });
});

describe('Taskbar window button management', function() {
    beforeEach(function() {
        setupTaskbarDOM();
        Taskbar.init();
    });
    afterEach(cleanup);

    it('should add window button on window-opened event', function() {
        document.getElementById('taskbar-windows').innerHTML = ''; LuCIDesktop.emit('window-opened', {id: 'win-1', title: 'Test Window'});
        var btn = document.querySelector('.taskbar-window-btn[data-window-id="win-1"]');
        assert.ok(btn, 'taskbar button created');
        assert.contains(btn.textContent, 'Test Window', 'button shows title');
    });

    it('should remove button on window-closed event', function() {
        LuCIDesktop.emit('window-opened', {id: 'win-x', title: 'Temp'});
        LuCIDesktop.emit('window-closed', {id: 'win-x'});
        var btn = document.querySelector('.taskbar-window-btn[data-window-id="win-x"]');
        assert.isNull(btn, 'button removed');
    });

    it('should highlight active window button on window-focused event', function() {
        LuCIDesktop.emit('window-opened', {id: 'win-a', title: 'A'});
        LuCIDesktop.emit('window-opened', {id: 'win-b', title: 'B'});
        LuCIDesktop.emit('window-focused', {id: 'win-b'});

        var btnA = document.querySelector('.taskbar-window-btn[data-window-id="win-a"]');
        var btnB = document.querySelector('.taskbar-window-btn[data-window-id="win-b"]');
        assert.ok(!btnA.classList.contains('active'), 'A not active');
        assert.ok(btnB.classList.contains('active'), 'B is active');
    });

    it('should dim minimized window button', function() {
        LuCIDesktop.emit('window-opened', {id: 'win-m', title: 'M'});
        LuCIDesktop.emit('window-minimized', {id: 'win-m'});

        var btn = document.querySelector('.taskbar-window-btn[data-window-id="win-m"]');
        assert.ok(btn.classList.contains('minimized'), 'button dimmed');
    });

    it('should un-dim on window-restored event', function() {
        LuCIDesktop.emit('window-opened', {id: 'win-r', title: 'R'});
        LuCIDesktop.emit('window-minimized', {id: 'win-r'});
        LuCIDesktop.emit('window-restored', {id: 'win-r'});

        var btn = document.querySelector('.taskbar-window-btn[data-window-id="win-r"]');
        assert.ok(!btn.classList.contains('minimized'), 'button restored');
    });

    it('should keep pinned window tab at the front of the taskbar', function() {
        LuCIDesktop.windows = LuCIDesktop.windows || {};
        LuCIDesktop.emit('window-opened', {id: 'win-1', title: 'One'});
        LuCIDesktop.emit('window-opened', {id: 'win-2', title: 'Two'});
        LuCIDesktop.windows['win-1'] = { pinned: false };
        LuCIDesktop.windows['win-2'] = { pinned: true };
        LuCIDesktop.emit('window-pinned', {id: 'win-2', pinned: true});

        var list = document.getElementById('taskbar-windows');
        var btns = list.querySelectorAll('.taskbar-window-btn');
        assert.equal(btns[0].getAttribute('data-window-id'), 'win-2', 'pinned tab first');
        assert.equal(btns[1].getAttribute('data-window-id'), 'win-1', 'normal tab second');

        // a new window opening must NOT push the pinned tab back
        LuCIDesktop.emit('window-opened', {id: 'win-3', title: 'Three'});
        LuCIDesktop.windows['win-3'] = { pinned: false };
        btns = list.querySelectorAll('.taskbar-window-btn');
        assert.equal(btns[0].getAttribute('data-window-id'), 'win-2', 'pinned stays first after new window');

        delete LuCIDesktop.windows['win-1'];
        delete LuCIDesktop.windows['win-2'];
        delete LuCIDesktop.windows['win-3'];
    });

    it('button click on active window should minimize', function() {
        LuCIDesktop.emit('window-opened', {id: 'win-f', title: 'Focused'});
        LuCIDesktop.emit('window-focused', {id: 'win-f'});
        LuCIDesktop.activeWindowId = 'win-f';

        var btn = document.querySelector('.taskbar-window-btn[data-window-id="win-f"]');
        var minimized = false;
        var orig = WM.minimize;
        WM.minimize = function(id) { if (id === 'win-f') minimized = true; };
        btn.click();
        WM.minimize = orig;
        assert.ok(minimized, 'minimize called on active window click');
    });

    it('button click on inactive window should focus', function() {
        LuCIDesktop.emit('window-opened', {id: 'win-i', title: 'Inactive'});
        LuCIDesktop.activeWindowId = 'win-other';

        var btn = document.querySelector('.taskbar-window-btn[data-window-id="win-i"]');
        var focused = false;
        var orig = WM.focus;
        WM.focus = function(id) { if (id === 'win-i') focused = true; };
        btn.click();
        WM.focus = orig;
        assert.ok(focused, 'focus called on inactive window click');
    });

    it('auto-refresh toggle: should exist and start ON by default', function() {
        // Add toggle button to test DOM (not in static skeleton)
        var tray = document.getElementById('taskbar-tray');
        var btn = document.createElement('button');
        btn.id = 'btn-auto-refresh';
        btn.className = 'toggle-switch on';
        tray.insertBefore(btn, tray.firstChild);

        // Set desktop-config to have auto_refresh: "1"
        var cfg = document.getElementById('desktop-config');
        var old = cfg.textContent;
        cfg.textContent = '{"theme":{"auto_refresh":"1"},"widgets":{},"pins":[]}';

        // Only call setupAutoRefresh (not full init) to avoid duplicate event listeners
        Taskbar.setupAutoRefresh();

        assert.ok(btn.classList.contains('on'), 'starts ON');

        cfg.textContent = old;
    });

    it('auto-refresh toggle: click toggles class and broadcasts', function() {
        var tray = document.getElementById('taskbar-tray');
        var btn = document.createElement('button');
        btn.id = 'btn-auto-refresh';
        btn.className = 'toggle-switch on';
        tray.insertBefore(btn, tray.firstChild);

        var cfg = document.getElementById('desktop-config');
        var old = cfg.textContent;
        cfg.textContent = '{"theme":{"auto_refresh":"1"},"widgets":{},"pins":[]}';

        // Track broadcast calls
        var broadcastCalls = [];
        var origBroadcast = IframeBridge.broadcastAutoRefresh;
        IframeBridge.broadcastAutoRefresh = function(on) { broadcastCalls.push(on); };

        // Only call setupAutoRefresh (not full init) to avoid duplicate event listeners
        Taskbar.setupAutoRefresh();

        // Click to turn OFF
        btn.click();
        assert.ok(!btn.classList.contains('on'), 'turned OFF');
        assert.equal(broadcastCalls.length, 1, 'broadcast called');
        assert.equal(broadcastCalls[0], false, 'broadcast OFF');

        // Click to turn ON
        btn.click();
        assert.ok(btn.classList.contains('on'), 'turned ON');
        assert.equal(broadcastCalls.length, 2, 'broadcast called again');
        assert.equal(broadcastCalls[1], true, 'broadcast ON');

        // Restore original
        IframeBridge.broadcastAutoRefresh = origBroadcast;
        cfg.textContent = old;
    });

    it('clock should update format HH:MM:SS', function() {
        var clock = document.getElementById('taskbar-clock');
        var text = clock.textContent;
        assert.ok(/\d{1,2}:\d{2}/.test(text), 'clock format: ' + text);
    });

    it('right-click on empty taskbar area opens no theme menu (0.1.0-274)', function() {
        // entry moved to the desktop context menu; the surface stays inert
        // (native browser menu is still suppressed)
        setupTaskbarDOM();
        var tb = document.getElementById('taskbar');
        tb.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        assert.isNull(document.getElementById('desktop-context-menu'),
            'no desktop menu from a taskbar right-click');
        assert.isNull(document.getElementById('taskbar-context-menu'),
            'retired taskbar menu stays gone');
    });

    it('Task Manager tucks into the tray overflow (^) popup (0.1.0-278)', function() {
        setupTaskbarDOM();
        withLayout(false, function() {
            if (!TrayManager.registry.taskmgr && Taskbar.setupTaskMgr) {
                Taskbar.setupTaskMgr();
            }
            assert.isNull(document.querySelector('#taskbar-tray .tray-item[data-tray-id="taskmgr"]'),
                'taskmgr is not a direct tray item anymore');
            var chev = document.querySelector('#taskbar-tray .tray-overflow');
            assert.ok(chev, 'overflow chevron sits in the tray');
            var panel = document.getElementById('tray-overflow-panel');
            assert.ok(panel, 'overflow panel exists (hidden by default)');
            chev.click();
            var btn = document.querySelector('#tray-overflow-panel .tray-item[data-tray-id="taskmgr"]');
            assert.ok(btn, 'taskmgr lives inside the overflow panel');
            assert.ok(btn.querySelector('svg'), 'SVG bar-chart icon rendered in the panel');
            var opened = null;
            var origOpen = WM.open;
            WM.open = function(url, title) { opened = { url: url, title: title }; };
            try {
                btn.click();
                assert.ok(opened, 'window opened after panel-icon click');
                assert.ok(opened.url.indexOf('/admin/desktop/taskmgr') !== -1,
                    'taskmgr url: ' + (opened && opened.url));
                assert.ok(!panel.classList.contains('open'), 'panel closes after the icon is used');
            } finally {
                WM.open = origOpen;
            }
        });
    });

    it('Task Manager stays a direct tray icon on mobile (0.1.0-298)', function() {
        setupTaskbarDOM();
        // clean slate: the desktop case above left a chevron and an
        // overflow-panel child behind
        var stale = document.querySelector('.tray-item[data-tray-id="taskmgr"]');
        if (stale) stale.remove();
        var oldChev = document.querySelector('#taskbar-tray .tray-overflow');
        if (oldChev) oldChev.remove();
        delete TrayManager.registry.taskmgr;
        delete TrayManager.items.taskmgr;
        withLayout(true, function() {
            Taskbar.setupTaskMgr();
            var direct = document.querySelector('#taskbar-tray .tray-item[data-tray-id="taskmgr"]');
            assert.ok(direct, 'taskmgr is a direct tray item on mobile');
            assert.ok(direct.querySelector('svg'), 'SVG icon rendered directly in the tray bar');
            assert.isNull(document.querySelector('#taskbar-tray .tray-overflow'),
                'no overflow chevron when the only overflow item is direct');
        });
    });

    it('setupTaskMgr defers while tray.js has not evaluated yet (0.1.0-277)', function() {
        setupTaskbarDOM();
        // clean slate: drop a button a prior test left in the DOM and the
        // registry entry so the install path really runs again
        var stale = document.querySelector('.tray-item[data-tray-id="taskmgr"]');
        if (stale) stale.remove();
        var oldChev = document.querySelector('#taskbar-tray .tray-overflow');
        if (oldChev) oldChev.remove();
        // tray.js keeps defs in .registry and rendered state in .items and
        // has no unregister API — erase both so the install path re-runs
        delete TrayManager.registry.taskmgr;
        delete TrayManager.items.taskmgr;
        withLayout(false, function() {
            var origTM = window.TrayManager;
            window.TrayManager = undefined;
            try {
                Taskbar.setupTaskMgr();
                assert.isNull(document.querySelector('.tray-item[data-tray-id="taskmgr"]'),
                    'deferred while window.TrayManager is absent (page keeps loading)');
            } finally {
                window.TrayManager = origTM;
            }
            Taskbar.setupTaskMgr();
            assert.ok(document.querySelector('#taskbar-tray .tray-overflow'),
                'overflow chevron appears once tray.js is reachable');
            var btn = document.querySelector('#tray-overflow-panel .tray-item[data-tray-id="taskmgr"]');
            assert.ok(btn, 'taskmgr item appears once tray.js is reachable');
            assert.ok(btn.querySelector('svg'), 'SVG icon rendered through the deferral path');
        });
    });
});


})();
