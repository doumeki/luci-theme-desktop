/* Desktop Theme — UI Logger
 *
 * Intercepts console.log/warn/error, buffers lines in memory,
 * and flushes to server every 5s or on page unload.
 * Log file on router: /var/log/desktop-ui.log
 * Auto-clears on new login (sysauth cookie change), NOT on F5.
 */
(function() {
    'use strict';
    var buf = [];
    var MAX = 200;
    var timer = null;
    var FLUSH_INTERVAL = 5000;

    function now() {
        var d = new Date();
        var pad = function(n) { return (n < 10 ? '0' : '') + n; };
        return d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate()) +
               ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    }

    function send(lines, clearFlag) {
        try {
            var xhr = new XMLHttpRequest();
            xhr.open('POST', '/cgi-bin/luci/admin/desktop/log', true);
            xhr.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded');
            var body = '';
            if (clearFlag) body = 'clear=1';
            if (lines) body += (body ? '&' : '') + 'lines=' + encodeURIComponent(lines);
            xhr.send(body);
        } catch(e) {}
    }

    function flush() {
        if (buf.length === 0) return;
        var lines = buf.join('\n') + '\n';
        buf = [];
        send(lines, false);
    }

    function add(level, args) {
        var line = now() + ' [' + level + '] ';
        for (var i = 0; i < args.length; i++) {
            if (i > 0) line += ' ';
            try {
                if (typeof args[i] === 'object') {
                    line += JSON.stringify(args[i]);
                } else {
                    line += String(args[i]);
                }
            } catch(e) {
                line += '[?]';
            }
        }
        buf.push(line);
        if (buf.length >= MAX) flush();
    }

    // Detect new login: compare sysauth cookie with stored value
    function checkLoginAndClear() {
        try {
            var m = document.cookie.match(/(?:^|;\s*)sysauth=([^;]+)/);
            var sid = m ? m[1] : '';
            if (!sid) return; // not logged in yet
            var last = localStorage.getItem('__desktop_last_sid');
            if (sid !== last) {
                // New login — clear server log
                send('', true);
                localStorage.setItem('__desktop_last_sid', sid);
                // Use original console.log (before interception) for this one message
                if (_orig.log) _orig.log.call(console, '[logger] new login detected, log cleared');
            }
        } catch(e) {}
    }

    // Intercept console methods
    var _orig = {};
    ['log', 'warn', 'error'].forEach(function(level) {
        _orig[level] = console[level];
        console[level] = function() {
            add(level, Array.prototype.slice.call(arguments));
            if (_orig[level]) _orig[level].apply(console, arguments);
        };
    });

    // Clear on new login
    checkLoginAndClear();

    // Periodic flush
    timer = setInterval(flush, FLUSH_INTERVAL);

    // Flush on page unload
    window.addEventListener('beforeunload', flush);
})();
