/* Widget: System Info
 *
 * Shows CPU load, memory usage, and uptime on the desktop.
 * Polls LuCI status API when on router, shows mock data in dev mode.
 */
(function() {
    'use strict';

    WidgetManager.register({
        id: 'system-info',
        name: _('System Info'),
        defaults: {
            x: -210,
            y: 240,
            opacity: 0.6,
            clickThrough: true,
            updateInterval: 3000
        },
        render: function(el, data) {
            data._ready = false;
            el.innerHTML =
                '<div class="widget-sysinfo">' +
                '<div class="widget-sysinfo-title">' + _('System') + '</div>' +
                '<div class="widget-sysinfo-row"><span class="label">' + _('CPU') + '</span><span class="value" id="si-cpu">--</span></div>' +
                '<div class="widget-sysinfo-row"><span class="label">' + _('Mem') + '</span><span class="value" id="si-mem">--</span></div>' +
                '<div class="widget-sysinfo-row"><span class="label">' + _('Up') + '</span><span class="value" id="si-uptime">--</span></div>' +
                '</div>';
        },
        update: function(el, data) {
            // Try to fetch from LuCI status API
            fetch('/cgi-bin/luci/admin/status/overview?status=1')
                .then(function(r) {
                    if (!r.ok) throw new Error('not on router');
                    return r.json();
                })
                .then(function(json) {
                    updateFromJSON(el, json);
                })
                .catch(function() {
                    // Dev mode: show mock data
                    updateMock(el);
                });
        },
        destroy: function(el) {
            // nothing to clean
        }
    });

    function updateFromJSON(el, json) {
        var cpu = json.load ? json.load[0] : '--';
        var memTotal = json.memory ? fmtBytes(json.memory.total) : '--';
        var memFree = json.memory ? fmtBytes(json.memory.free) : '--';
        var uptime = json.uptime ? fmtUptime(json.uptime) : '--';

        setVal(el, 'si-cpu', cpu + '%');
        setVal(el, 'si-mem', memFree + '/' + memTotal);
        setVal(el, 'si-uptime', uptime);
    }

    function updateMock(el) {
        setVal(el, 'si-cpu', Math.floor(Math.random() * 30 + 5) + '%');
        setVal(el, 'si-mem', '3.2G/7.8G');
        setVal(el, 'si-uptime', (Math.floor(Math.random() * 72 + 1)) + 'h');
    }

    function setVal(el, id, val) {
        var span = el.querySelector('#' + id);
        if (span) span.textContent = val;
    }

    function fmtBytes(b) {
        if (b >= 1073741824) return (b / 1073741824).toFixed(1) + 'G';
        if (b >= 1048576) return (b / 1048576).toFixed(0) + 'M';
        return (b / 1024).toFixed(0) + 'K';
    }

    function fmtUptime(s) {
        var d = Math.floor(s / 86400);
        var h = Math.floor((s % 86400) / 3600);
        if (d > 0) return d + 'd ' + h + 'h';
        return h + 'h';
    }
})();
