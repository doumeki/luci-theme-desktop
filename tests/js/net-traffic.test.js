/* net-traffic.test.js — Network Traffic widget (first third-party-style
 * widget written against the formal API; exercises the loadOptions
 * contract for dynamic select options).
 *
 * Sync-only: registration fields, render skeleton, options schema.
 * The async paths (rate differencing from luci-bwc samples, loadOptions
 * filling the select) live in widget-async.test.js with mocked fetch.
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

function def() { return WidgetManager.registry['net-traffic']; }

describe('net-traffic widget', function() {
    beforeEach(setupWidgetDOM);

    it('is registered with the loadOptions contract', function() {
        var d = def();
        assert.ok(d, 'net-traffic registered');
        assert.equal(d.name, 'Network Traffic');
        assert.equal(d.updateInterval, 1000, '1s polling');
        assert.equal(d.clearable, false, 'no user content');
        assert.ok(d.options.iface, 'iface option declared');
        assert.equal(d.options.iface.type, 'select');
        assert.equal(d.options.iface.default, 'wan');
        assert.equal(typeof d.options.iface.loadOptions, 'function', 'dynamic interface list');
        assert.ok(d.options.showIfaceInfo, 'interface-info toggle declared');
        assert.equal(d.options.showIfaceInfo.type, 'checkbox');
        assert.equal(d.options.showIfaceInfo.default, true, 'shown by default');
        assert.ok(d.options.showIPv6, 'IPv6 toggle declared');
        assert.equal(d.options.showIPv6.type, 'checkbox');
        assert.equal(d.options.showIPv6.default, true, 'IPv6 shown when available');
    });

    it('render builds the skeleton with placeholders', function() {
        WidgetManager.enable('net-traffic');
        var el = WidgetManager.instances['net-traffic-1'].el;
        assert.contains(el.textContent, 'Network Traffic', 'title');
        assert.equal(el.querySelector('.nt-rx').textContent, '--', 'rx placeholder');
        assert.equal(el.querySelector('.nt-tx').textContent, '--', 'tx placeholder');
        assert.equal(el.querySelector('.nt-ip').textContent, '--', 'IP placeholder');
        assert.equal(el.querySelector('.nt-ip6-row').style.display, 'none',
            'IPv6 row hidden until the interface reports one');
        assert.equal(el.querySelector('.nt-uptime').textContent, '--', 'uptime placeholder');
        assert.equal(el.querySelector('.nt-iface').textContent, 'wan', 'default iface shown');
    });

    it('render shows the configured interface', function() {
        WidgetManager.enable('net-traffic', { data: { iface: 'br-lan' } });
        var el = WidgetManager.instances['net-traffic-1'].el;
        assert.equal(el.querySelector('.nt-iface').textContent, 'br-lan');
    });

    it('Show IPv6 checkbox controls the IPv6 row', function() {
        WidgetManager.enable('net-traffic', { data: { showIPv6: false } });
        var el = WidgetManager.instances['net-traffic-1'].el;
        assert.ok(!el.querySelector('.nt-ip6-row'), 'IPv6 row absent when disabled');
        assert.ok(el.querySelector('.nt-ip'), 'IPv4 row stays visible');
    });

    it('Interface info checkbox controls the IP/uptime rows', function() {
        WidgetManager.enable('net-traffic', { data: { showIfaceInfo: false } });
        var el = WidgetManager.instances['net-traffic-1'].el;
        assert.ok(!el.querySelector('.nt-ip'), 'IP row hidden when disabled');
        assert.ok(!el.querySelector('.nt-ip6-row'), 'IPv6 row hidden when disabled');
        assert.ok(!el.querySelector('.nt-uptime'), 'uptime row hidden when disabled');
        assert.ok(el.querySelector('.nt-rx') && el.querySelector('.nt-tx'),
            'rate rows stay visible');
    });
});

})();
