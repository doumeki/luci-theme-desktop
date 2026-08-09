/* Widget: Network Traffic
 *
 * Real-time per-interface bandwidth (rx/tx rates, 1s polling).
 *
 * Data sources (legacy LuCI APIs in this build):
 *   - interface list: POST /cgi-bin/luci/rpc/sys
 *       {"id":1,"method":"net.devices","params":[]} → {result: ["br-lan",...]}
 *     loaded async into the settings panel via the options loadOptions
 *     contract (static {wan,lan} list is the offline fallback)
 *   - rate samples: GET /cgi-bin/luci/admin/status/realtime/bandwidth_status?iface=X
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
        return fetch('/cgi-bin/luci/rpc/sys', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: 1, method: 'net.devices', params: [] })
        }).then(function(r) { return r.json(); }).then(function(j) {
            if (!j || !j.result || !j.result.length) return null;
            var list = {};
            j.result.forEach(function(name) { if (!IGNORE_IFACES[name]) list[name] = name; });
            return list;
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
            el.style.cssText = el.style.cssText +
                'width:190px;background:rgba(16,18,24,0.85);border-radius:6px;' +
                'padding:8px 12px;font:12px/1.6 monospace;color:#e0e6f0;' +
                'box-shadow:2px 2px 10px rgba(0,0,0,0.35);cursor:default;' +
                'user-select:none;';
            el.innerHTML =
                '<div style="font-weight:600;font-size:11px;margin-bottom:6px;color:#8ab4f8;">' +
                    _('Network Traffic') + ' <span class="nt-iface" style="opacity:0.55;">' +
                    (data.iface || '') + '</span></div>' +
                '<div style="display:flex;justify-content:space-between;gap:8px;">' +
                    '<span style="color:#6eb5f7;">&#8595; ' + _('Download') + '</span>' +
                    '<span class="nt-rx" style="text-align:right;">--</span></div>' +
                '<div style="display:flex;justify-content:space-between;gap:8px;">' +
                    '<span style="color:#7ec8a0;">&#8593; ' + _('Upload') + '</span>' +
                    '<span class="nt-tx" style="text-align:right;">--</span></div>';
        },
        // Async update: return the fetch Promise. WM prevents overlapping
        // ticks and swallows rejections — the catch is the offline fallback.
        update: function(el, data) {
            if (!data.iface) return Promise.resolve();
            return fetch('/cgi-bin/luci/admin/status/realtime/bandwidth_status?iface=' +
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
