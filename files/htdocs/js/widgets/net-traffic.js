/* Widget: Network Traffic
 *
 * Real-time per-interface bandwidth (rx/tx rates, 1s polling).
 *
 * Data sources (version-agnostic — modern LuCI dropped luci.rpc):
 *   - interface list: GET /cgi-bin/luci/admin/desktop/interfaces
 *       → ["br-lan", "eth0", ...] (theme controller reads /proc/net/dev)
 *     loaded async into the settings panel via the options loadOptions
 *     contract (static {wan,lan} list is the offline fallback)
 *   - rate samples: GET /cgi-bin/luci/admin/nlbw/realtime/bandwidth_status/IFACE
 *       → [[time, rxb, rxp, txb, txp], ...] (luci-bwc history; iface must be
 *     a URL path arg — the call() handler never sees query strings)
 *     The last two samples are differenced for the current rate — the
 *     same math LuCI's own realtime graphs use. Missing/single samples
 *     (interface down, daemon just started) show "--".
 */
(function() {
    'use strict';

    var IGNORE_IFACES = { lo: 1 };   // loopback is noise for a traffic widget

    // luci-bwc sample: [time, rxb, rxp, txb, txp] — cumulative bytes/pkts.
    // time is a unix *seconds* timestamp (one sample per second).
    function diffRate(samples) {
        if (!samples || samples.length < 2) return null;
        var a = samples[samples.length - 2];
        var b = samples[samples.length - 1];
        var dt = b[0] - a[0];   // seconds
        if (dt <= 0 || b[1] < a[1] || b[3] < a[3]) return null;   // no data / counter reset
        return { rx: (b[1] - a[1]) / dt, tx: (b[3] - a[3]) / dt };   // bytes/s
    }

    // luci-bwc emits each row as "[ t, rx, rxp, tx, txp ]," — the action
    // wraps them in brackets, producing an array with a trailing comma,
    // which strict JSON.parse rejects. Trim the trailing comma first.
    function parseSamples(txt) {
        if (!txt) return null;
        var clean = txt.trim().replace(/,\s*\]\s*$/, ']');
        try {
            var a = JSON.parse(clean);
            return Array.isArray(a) ? a : null;
        } catch(e) { return null; }
    }

    // The default iface ('wan') may not exist on the device (real names
    // like pppoe-wan / br-lan). When the current iface yields no samples,
    // pick the first real interface from the theme endpoint once and retry.
    // Only auto-adopt while the iface is still the 'wan' placeholder: an
    // explicitly chosen iface is the user's intent — respect it even when
    // it's momentarily silent (ppp down, no samples) instead of silently
    // swapping the selection out from under them.
    function pickRealIface(data) {
        return fetch('/cgi-bin/luci/admin/desktop/interfaces')
            .then(function(r) { return r.json(); })
            .then(function(list) {
                var real = (list || []).filter(function(n) { return n && !IGNORE_IFACES[n]; });
                if (!real.length) return false;
                if (real.indexOf(data.iface) !== -1) return false;   // chosen iface exists — fine
                if (data.iface !== 'wan') return false;              // user picked something else — respect it
                data.iface = real[0];
                return true;
            })
            .catch(function() { return false; });
    }

    function fmtRate(bytesPerSec) {
        if (bytesPerSec == null || isNaN(bytesPerSec)) return '--';
        var v = bytesPerSec * 8;   // bits/s
        if (v >= 1e6) return (v / 1e6).toFixed(1) + ' Mb/s';
        if (v >= 1e3) return (v / 1e3).toFixed(0) + ' kb/s';
        return v.toFixed(0) + ' b/s';
    }

    function renderRate(el, rate) {
        var rxEl = el.querySelector('.nt-rx');
        var txEl = el.querySelector('.nt-tx');
        if (rxEl) rxEl.textContent = fmtRate(rate ? rate.rx : null);
        if (txEl) txEl.textContent = fmtRate(rate ? rate.tx : null);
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
        resizable: true,   // bottom-right handle drags px width/height
        // clearable defaults to false (no user content) — nothing to declare
        defaults: {
            x: -240,
            y: 120,
            opacity: 0.85,
            clickThrough: false,
            scale: 1.0
        },
        // Interface picker: static options render immediately; loadOptions
        // replaces them with the live net.devices list once the panel opens.
        // accent colors the text (title + rates via --widget-accent); bg
        // colors the card (--widget-bg-color, alpha from the opacity
        // slider). Both ride WM._applyOptionStyles. Order matches
        // system-info (accent before bg).
        options: {
            accent:       { type: 'color', label: _('Accent color'), default: '#ffffff' },
            bg:           { type: 'color', label: _('Card background'), default: '#0a0e14' },
            hideBgAtZero: { type: 'checkbox', label: _('Hide background at 0% opacity'), default: false },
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
            // Per-widget 0% policy: mirrors data.hideBgAtZero onto the
            // instance element (CSS: [data-opacity="0"][data-hide-bg="1"]).
            if (data.hideBgAtZero) el.setAttribute('data-hide-bg', '1');
            else el.removeAttribute('data-hide-bg');
            // Fixed 190px default for the non-resizable case only. A
            // resizable instance gets its px size from the user's drag
            // (config width, restored by enable) — appending width here
            // would override it on every re-render (option change, iface
            // switch) and undo the resize.
            if (!this.resizable) el.style.cssText = el.style.cssText + 'width:190px;';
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
        update: function(el, data, api) {
            if (!data.iface) return Promise.resolve();
            // The endpoint is a LuCI `call()` handler: it receives the
            // interface ONLY as a URL path arg (the stock bandwidth page
            // polls build_url("admin/nlbw/realtime/bandwidth_status",
            // dev)). A ?iface= query string never reaches action_bandwidth
            // — iface stays nil and luci-bwc emits "[]" forever.
            return fetch('/cgi-bin/luci/admin/nlbw/realtime/bandwidth_status/' +
                    encodeURIComponent(data.iface))
                .then(function(r) { return r.text(); })
                .then(function(txt) {
                    var samples = parseSamples(txt);
                    // Bad/unknown iface (default 'wan' often doesn't exist
                    // on the device): adopt the first real interface once.
                    if (!samples || samples.length < 2) {
                        return pickRealIface(data).then(function(switched) {
                            if (!switched) { renderRate(el, null); return; }
                            if (api && api.saveConfig) api.saveConfig();
                            return fetch('/cgi-bin/luci/admin/nlbw/realtime/bandwidth_status/' +
                                    encodeURIComponent(data.iface))
                                .then(function(r) { return r.text(); })
                                .then(function(txt2) { renderRate(el, diffRate(parseSamples(txt2))); });
                        });
                    }
                    renderRate(el, diffRate(samples));
                })
                .catch(function() {
                    renderRate(el, null);
                });
        }
    });
})();
