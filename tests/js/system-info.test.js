/* system-info.test.js — System Info widget (Widget API reference widget)
 *
 * Sync-only assertions: the async fetch path (real data vs mock fallback)
 * resolves outside the sync test framework — covered by TEST-PLAN as
 * runtime-verification. Here we pin the render skeleton, the options
 * schema, and the async update contract (update returns a Promise).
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
    WidgetManager.instances = {};
    WidgetManager._nextNum = {};
    WidgetManager._preservedConfigs = {};
}

function sysinfoDef() { return WidgetManager.registry['system-info']; }

describe('system-info widget', function() {
    beforeEach(setupWidgetDOM);

    it('is registered (production-enabled)', function() {
        assert.ok(sysinfoDef(), 'system-info registered');
        assert.equal(sysinfoDef().name, 'System Info');
        assert.equal(sysinfoDef().updateInterval, 3000, 'top-level updateInterval');
    });

    it('render builds the skeleton with placeholders', function() {
        WidgetManager.enable('system-info');
        var el = WidgetManager.instances['system-info-1'].el;
        assert.ok(el.querySelector('.widget-sysinfo-title'), 'title div');
        assert.equal(el.querySelector('.widget-sysinfo-title').textContent, 'System');
        assert.equal(el.querySelector('#si-cpu').textContent, '--', 'cpu placeholder');
        assert.equal(el.querySelector('#si-mem').textContent, '--', 'mem placeholder');
        assert.equal(el.querySelector('#si-uptime').textContent, '--', 'uptime placeholder');
    });

    it('showTemp option (default true) renders the temperature row', function() {
        WidgetManager.enable('system-info');
        var el = WidgetManager.instances['system-info-1'].el;
        assert.ok(el.querySelector('#si-temp'), 'temp row present by default');
    });

    it('showTemp:false hides the temperature row', function() {
        WidgetManager.enable('system-info');
        var inst = WidgetManager.instances['system-info-1'];
        inst.data.showTemp = false;
        inst._api.rerender();
        assert.ok(!inst.el.querySelector('#si-temp'), 'temp row hidden');
    });

    it('no per-widget colors — accent/bg variables never exported', function() {
        // The widget's text uses the theme foreground and the card the
        // theme background: without accent/bg options declared, WM must
        // NOT touch --widget-accent/--widget-bg-color (the card follows
        // the theme defaults, and the opacity slider fades only the
        // background via --widget-bg-alpha).
        WidgetManager.enable('system-info');
        var inst = WidgetManager.instances['system-info-1'];
        assert.equal(inst.el.style.getPropertyValue('--widget-accent'), '',
            'no accent variable');
        assert.equal(inst.el.style.getPropertyValue('--widget-bg-color'), '',
            'no bg-color variable');
        assert.equal(inst.el.style.getPropertyValue('--widget-bg-alpha'), '0.6',
            'default opacity exported as background alpha');
    });

    it('update returns a Promise (async update contract)', function() {
        WidgetManager.enable('system-info');
        var inst = WidgetManager.instances['system-info-1'];
        var def = sysinfoDef();
        var p = def.update.call(def, inst.el, inst.data, inst._api);
        assert.ok(p && typeof p.then === 'function', 'update is thenable');
    });

    it('options schema: refresh is apply:false, no color options', function() {
        var opts = sysinfoDef().options;
        assert.equal(opts.refresh.type, 'number');
        assert.equal(opts.refresh.apply, false, 'no re-render on interval change');
        assert.equal(opts.refresh.default, 3);
        assert.equal(opts.showTemp.type, 'checkbox');
        // Colors are theme-level now (foreground + background); per-widget
        // accent/bg options were removed — nothing to declare here.
        assert.ok(!('accent' in opts), 'no accent option');
        assert.ok(!('bg' in opts), 'no bg option');
    });
});

})();
