/* Widget: Network Traffic
 *
 * Real-time per-interface bandwidth (rx/tx rates, 1s polling).
 *
 * Data sources (version-agnostic — modern LuCI dropped luci.rpc):
 *   - interface list: GET /cgi-bin/luci/admin/desktop/interfaces
 *       → ["br-lan", "eth0", ...] (theme controller reads /proc/net/dev)
 *     loaded async into the settings panel via the options loadOptions
 *     contract (static {wan,lan} list is the offline fallback)
 *   - rate samples: GET /cgi-bin/luci/admin/nlbw/realtime/bandwidth_status?iface=X
 *       → [[time, rxb, rxp, txb, txp], ...] (luci-bwc history)
 *     The last two samples are differenced for the current rate — the
 *     same math LuCI's own realtime graphs use. Missing/single samples
 *     (interface down, daemon just started) show "--".
 */
(function() {
    'use strict';

    var IGNORE_IFACES = { lo: 1 };   // loopback is noise for a traffic widget

    // luci-bwc sample: [time, rxb, rxp, txb, txp] — cumulative bytes/pkts
    function diffRate(samples) {
        if (!samples || samples.length < 2) return null;
        var a = samples[samples.length - 2];
        var b = samples[samples.length - 1];
        var dt = (b[0] - a[0]) / 1000;   // seconds
        if (dt <= 0 || b[1] < a[1] || b[3] < a[3]) return null;   // no data / counter reset
        return { rx: (b[1] - a[1]) / dt, tx: (b[3] - a[3]) / dt };   // bytes/s
    }

    function fmtRate(bytesPerSec) {
        if (bytesPerSec == null || isNaN(bytesPerSec)) return '--';
        var v = bytesPerSec * 8;   // bits/s
        if (v >= 1e6) return (v / 1e6).toFixed(1) + ' Mb/s';
        if (v >= 1e3) return (v / 1e3).toFixed(0) + ' kb/s';
        return v.toFixed(0) + ' b/s';
    }

    function loadIfaceList() {
        return fetch('/cgi-bin/luci/admin/desktop/interfaces')
            .then(function(r) { return r.json(); }).then(function(list) {
            if (!list || !list.length) return null;
            var out = {};
            list.forEach(function(name) { if (!IGNORE_IFACES[name]) out[name] = name; });
            return out;
        });
    }

    WidgetManager.register({
        id: 'net-traffic',
        name: _('Network Traffic'),
        updateInterval: 1000,
        clearable: false,   // no user content — no "Clear data" button
        defaults: {
            x: -240,
            y: 120,
            opacity: 0.85,
            clickThrough: false,
            scale: 1.0
        },
        // Interface picker: static options render immediately; loadOptions
        // replaces them with the live net.devices list once the panel opens.
        options: {
            iface: {
                type: 'select',
                label: _('Interface'),
                options: { wan: 'WAN', lan: 'LAN' },
                loadOptions: loadIfaceList,
                default: 'wan'
            }
        },
        render: function(el, data) {
            el.setAttribute('data-mode', 'traffic');
            el.style.cssText = el.style.cssText + 'width:190px;';
            el.innerHTML =
                '<div class="widget-card">' +
                    '<div class="widget-card-title">' + _('Network Traffic') +
                        ' <span class="nt-iface">' + (data.iface || '') + '</span></div>' +
                    '<div class="widget-card-row"><span class="label nt-rx-label">&#8595; ' +
                        _('Download') + '</span><span class="value nt-rx">--</span></div>' +
                    '<div class="widget-card-row"><span class="label nt-tx-label">&#8593; ' +
                        _('Upload') + '</span><span class="value nt-tx">--</span></div>' +
                '</div>';
        },
        // Async update: return the fetch Promise. WM prevents overlapping
        // ticks and swallows rejections — the catch is the offline fallback.
        update: function(el, data) {
            if (!data.iface) return Promise.resolve();
            // Modern LuCI (git-26.x+) moved bandwidth_status under
            // admin/nlbw/realtime/ — luci-bwc output shape is unchanged.
            return fetch('/cgi-bin/luci/admin/nlbw/realtime/bandwidth_status?iface=' +
                    encodeURIComponent(data.iface))
                .then(function(r) { return r.json(); })
                .then(function(samples) {
                    var rate = diffRate(samples);
                    var rxEl = el.querySelector('.nt-rx');
                    var txEl = el.querySelector('.nt-tx');
                    if (rxEl) rxEl.textContent = fmtRate(rate ? rate.rx : null);
                    if (txEl) txEl.textContent = fmtRate(rate ? rate.tx : null);
                })
                .catch(function() {
                    var rxEl = el.querySelector('.nt-rx');
                    var txEl = el.querySelector('.nt-tx');
                    if (rxEl) rxEl.textContent = '--';
                    if (txEl) txEl.textContent = '--';
                });
        }
    });
})();
