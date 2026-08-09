/* widget-async.test.js — async update runtime behavior (real timers).
 *
 * These tests return Promises — testRunner.run() awaits each thenable
 * (10s watchdog) before starting the next test. Real setInterval ticks
 * (50ms) drive the update loop; we assert overlap guarding, rejection
 * swallowing and flag reset — the behavior WIDGET-API.md promises but a
 * sync framework cannot observe.
 */
(function() {
'use strict';

function setupWidgetDOM() {
    var layer = document.getElementById('widget-layer');
    if (!layer) {
        layer = document.createElement('div');
        layer.id = 'widget-layer';
        document.body.appendChild(layer);
    }
    layer.innerHTML = '';
    WidgetManager.closeSettings();

    if (!window.__BASE_WIDGET_REGISTRY__) window.__BASE_WIDGET_REGISTRY__ = Object.assign({}, WidgetManager.registry);
    WidgetManager.registry = Object.assign({}, window.__BASE_WIDGET_REGISTRY__);
    WidgetManager.instances = {};
    WidgetManager._nextNum = {};
    WidgetManager._preservedConfigs = {};
}

function sleep(ms) {
    return new Promise(function(res) { setTimeout(res, ms); });
}

function registerAsyncWidget(id, updateFn) {
    WidgetManager.register({
        id: id,
        name: 'Async ' + id,
        updateInterval: 50,          // real ticks: 20/s
        defaults: { x: 10, y: 10 },
        render: function(el) { el.textContent = 'x'; },
        update: updateFn
    });
    WidgetManager.enable(id);
    return WidgetManager.instances[id + '-1'];
}

describe('Widget API: async update runtime', function() {
    beforeEach(setupWidgetDOM);

    it('ticks do not overlap a pending update', function() {
        var calls = 0;
        var release = null;
        var inst = registerAsyncWidget('async-overlap', function() {
            calls++;
            return new Promise(function(res) { release = res; });
        });
        return sleep(160).then(function() {   // ~3 tick windows, first still pending
            assert.equal(calls, 1, 'update called once while pending (got ' + calls + ')');
            assert.equal(inst._updating, true, 'updating flag set while pending');
            release();
            return sleep(140);                // next tick after settle
        }).then(function() {
            assert.equal(calls, 2, 'update resumes after settle (got ' + calls + ')');
        });
    });

    it('rejected update is swallowed and the cycle continues', function() {
        var calls = 0;
        var unhandled = 0;
        var onUnhandled = function() { unhandled++; };
        window.addEventListener('unhandledrejection', onUnhandled);
        var inst = registerAsyncWidget('async-rej', function() {
            calls++;
            return Promise.reject(new Error('boom'));
        });
        return sleep(260).then(function() {   // ~5 tick windows
            window.removeEventListener('unhandledrejection', onUnhandled);
            assert.ok(calls >= 2, 'update keeps firing after rejection (got ' + calls + ')');
            assert.equal(inst._updating, false, 'updating flag reset after rejection');
            assert.equal(unhandled, 0, 'no unhandledrejection events');
        });
    });

    it('disable during a pending update is safe', function() {
        var calls = 0;
        var release = null;
        registerAsyncWidget('async-disable', function() {
            calls++;
            return new Promise(function(res) { release = res; });
        });
        var iid = 'async-disable-1';
        return sleep(120).then(function() {
            assert.equal(calls, 1, 'update is pending');
            WidgetManager.disable(iid);
            assert.ok(!WidgetManager.instances[iid], 'instance removed');
            release();                        // settle after disable: harmless
            return sleep(50);
        });
    });
});

})();
