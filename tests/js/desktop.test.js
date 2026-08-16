/* desktop.test.js — Desktop shortcut availability probing
 *
 * Regression (2026-08-16, 1.1 ImmortalWrt ucode runtime): the Terminal
 * default shortcut is runtime-dependent (_runtimePath) — ucode serves
 * /admin/system/ttyd/ttyd, Lua keeps /admin/system/terminal. The footer
 * injects window.__LUCI_RUNTIME__ AFTER desktop.js is registered (and
 * Desktop.init ran), so probeDefaultShortcuts() resolved the path with
 * __LUCI_RUNTIME__ still undefined → fell back to the Lua path → the
 * ucode path was never probed → a 404 icon stayed on the desktop.
 *
 * These tests replay the probe with a mocked fetch to pin the behavior:
 * the URL actually probed must match the CURRENT runtime, and a 404 must
 * hide the icon.
 */
(function() {
'use strict';

// Runtime resolution, mirroring desktop.js runtimeTerminalUrl().
function terminalUrl() {
    return (window.__LUCI_RUNTIME__ === 'ucode')
        ? '/cgi-bin/luci/admin/system/ttyd/ttyd'
        : '/cgi-bin/luci/admin/system/terminal';
}

describe('Desktop terminal shortcut availability probe', function() {
    var origFetch, origRuntime, origUnavailable, origRender;

    function setupMenu(hasTerminal) {
        // Real menu hrefs are FULL paths (verified on 1.1):
        // "/cgi-bin/luci/admin/status/overview" etc.
        window.LuCIMenuData = [{
            href: '/cgi-bin/luci/admin/status/overview',
            subs: [
                { href: '/cgi-bin/luci/admin/system/system' },
                { href: '/cgi-bin/luci/admin/network/firewall' }
            ].concat(hasTerminal ? [{ href: '/cgi-bin/luci/admin/system/ttyd/ttyd' }] : [])
        }];
    }

    beforeEach(function() {
        origFetch = window.fetch;
        origRuntime = window.__LUCI_RUNTIME__;
        origUnavailable = window.Desktop._unavailable;
        origRender = window.Desktop.renderShortcuts;
        // stub render so the probe's re-render is observable but harmless
        window.Desktop.renderShortcuts = function() { window.Desktop._renderCount = (window.Desktop._renderCount || 0) + 1; };
        // fresh state
        window.Desktop._unavailable = null;
        window.Desktop._renderCount = 0;
    });

    afterEach(function() {
        window.fetch = origFetch;
        window.__LUCI_RUNTIME__ = origRuntime;
        window.Desktop._unavailable = origUnavailable;
        window.Desktop.renderShortcuts = origRender;
        delete window.LuCIMenuData;
    });

    it('probes the UCODE terminal URL when __LUCI_RUNTIME__=ucode (regression)', function() {
        // ttyd NOT installed, terminal absent from menu tree → must probe
        // the ucode path /admin/system/ttyd/ttyd (not the Lua path).
        setupMenu(false);
        window.__LUCI_RUNTIME__ = 'ucode';
        var probed = [];
        window.fetch = function(url, opts) {
            probed.push(url);
            return Promise.resolve({ ok: false, status: 404 });   // 404 → hide
        };
        window.Desktop.probeDefaultShortcuts();
        // fetch is async; probe resolves after the microtask chain
        return Promise.resolve().then(function() {
            assert.ok(probed.indexOf('/cgi-bin/luci/admin/system/ttyd/ttyd') !== -1,
                'probed ucode terminal path, got: ' + probed.join(','));
            assert.ok(probed.indexOf('/cgi-bin/luci/admin/system/terminal') === -1,
                'did NOT probe the Lua path, got: ' + probed.join(','));
            assert.ok(window.Desktop._unavailable['/cgi-bin/luci/admin/system/ttyd/ttyd'],
                'ucode terminal marked unavailable on 404');
        });
    });

    it('probes the LUA terminal URL when __LUCI_RUNTIME__=lua', function() {
        setupMenu(false);
        window.__LUCI_RUNTIME__ = 'lua';
        var probed = [];
        window.fetch = function(url, opts) {
            probed.push(url);
            return Promise.resolve({ ok: false, status: 404 });
        };
        window.Desktop.probeDefaultShortcuts();
        return Promise.resolve().then(function() {
            assert.ok(probed.indexOf('/cgi-bin/luci/admin/system/terminal') !== -1,
                'probed lua terminal path, got: ' + probed.join(','));
        });
    });

    it('skips probing when the terminal is in the menu tree (installed)', function() {
        // ttyd installed → menu tree contains the ucode path → no probe,
        // icon stays.
        setupMenu(true);
        window.__LUCI_RUNTIME__ = 'ucode';
        var probed = [];
        window.fetch = function(url, opts) {
            probed.push(url);
            return Promise.resolve({ ok: true, status: 200 });
        };
        window.Desktop.probeDefaultShortcuts();
        return Promise.resolve().then(function() {
            assert.ok(probed.indexOf('/cgi-bin/luci/admin/system/ttyd/ttyd') === -1,
                'no probe when menu tree has the terminal');
            assert.ok(!window.Desktop._unavailable['/cgi-bin/luci/admin/system/ttyd/ttyd'],
                'terminal not marked unavailable when in menu tree');
        });
    });

    it('regression: boot-time probe (pre-footer) must still hide the 404 terminal on ucode', function() {
        // THE actual bug (1.1 ImmortalWrt): Desktop.init ran at module
        // registration — BEFORE the footer injected __LUCI_RUNTIME__ —
        // so the probe resolved the Lua path and the ucode ttyd path was
        // never probed/hidden (icon stayed, page 404s).
        // Fix: probe moved out of init; shell.js boot() re-runs it AFTER
        // the footer injected the runtime. This test simulates the
        // FIXED sequence: probe runs with __LUCI_RUNTIME__=ucode set
        // (boot semantics) and the 404 must hide the ucode icon.
        setupMenu(false);
        window.__LUCI_RUNTIME__ = 'ucode';   // footer already injected (boot)
        var probed = [];
        window.fetch = function(url, opts) {
            probed.push(url);
            return Promise.resolve({ ok: false, status: 404 });
        };
        window.Desktop.probeDefaultShortcuts();
        return Promise.resolve().then(function() {
            var ucodeProbed = probed.indexOf('/cgi-bin/luci/admin/system/ttyd/ttyd') !== -1;
            var hidden = !!(window.Desktop._unavailable || {})['/cgi-bin/luci/admin/system/ttyd/ttyd'];
            assert.ok(ucodeProbed && hidden,
                'ucode terminal probed & hidden on boot-time probe, got probes: ' + probed.join(','));
        });
    });

    it('Desktop.init must NOT probe before the runtime is injected', function() {
        // The fix moves probing out of init (register time, pre-footer).
        // Pin that: with __LUCI_RUNTIME__ undefined, calling init must not
        // fire any terminal probe (the boot() re-probe is the only place).
        setupMenu(false);
        window.__LUCI_RUNTIME__ = undefined;
        var probed = [];
        window.fetch = function(url, opts) {
            probed.push(url);
            return Promise.resolve({ ok: false, status: 404 });
        };
        // init does loadConfig/render — call it directly and watch probes.
        window.Desktop.init();
        return Promise.resolve().then(function() {
            assert.equal(probed.length, 0,
                'no terminal probe from init before runtime injection (got: ' + probed.join(',') + ')');
        });
    });
});
})();
