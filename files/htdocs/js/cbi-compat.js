/* cbi-compat.js — Save&Apply compatibility for old-style Lua CBI pages
 * inside the embed shell (included by both header templates, embed branch).
 *
 * luci-compat renders old Lua CBI pages with a Save & Apply button that
 * has NO name attribute (the apply flag is passed via
 * onclick="cbi_submit(this, 'cbi.apply')"). The embed shell must:
 *   - recognize that button (click interceptor) and submit it with
 *     embed=1 + a replayed cbi.apply hidden input, suppressing the
 *     native onclick (preventDefault does not stop attribute handlers —
 *     stopPropagation does)
 *   - fire L.ui.changes.apply() on the POST response page, because the
 *     compat footer's luci-loaded listener reliably misses the event on
 *     fast-boot embed pages (pending changes would never be committed)
 *   - dedupe concurrent apply triggers (a second concurrent
 *     apply_rollback is rejected by rpcd with Permission denied)
 *
 * New-style (ucode) pages keep their native flow: their button carries
 * name="cbi.apply" and the client applies changes itself. cbi Button
 * options (cert download, diagnostics…) share the cbi-button-apply
 * class but their onclick never contains 'cbi.apply' — they submit
 * natively.
 *
 * Full pitfall chain: see the surrounding code.
 */
/* Legacy Lua CBI templates (e.g. nlbw usage) still call LuCI's old `$()`
 * helper, but the modern embed header no longer loads luci.js. Provide the
 * exact alias they expect; do not override a page that ships its own. */
if (typeof window.$ !== 'function') {
    window.$ = function(id) { return document.getElementById(id); };
}

/* Old Lua pages also expect the legacy header's #xhr_poll_status toggle.
 * The embed header uses the taskbar auto-refresh switch instead, so give
 * them a hidden stub: their init code only binds onclick to it, and the
 * polling itself is driven by XHR.poll / the bridge. */
(function() {
    if (document.getElementById('xhr_poll_status')) return;
    var el = document.createElement('span');
    el.id = 'xhr_poll_status';
    el.style.display = 'none';
    (document.body || document.documentElement).appendChild(el);
})();

/* Collect uncaught embed-page errors as diagnostics only.
 *
 * This used to draw a fixed red strip at the bottom of the page ("Embed JS
 * error: ... (截图反馈)"). On a phone that was the only clue, but the strip
 * covers real UI, and third-party apps can throw harmless errors, so the
 * message now goes to diagnostics instead of the screen:
 *   - console.error('[desktop-embed]', ...)
 *   - window.__DESKTOP_EMBED_ERRORS__ (bounded, newest last)
 *   - the desktop shell via postMessage({type:'embed-error'}), which keeps
 *     a shell-side copy (see iframe-bridge.js)
 * Read them from the page/shell console with:
 *   copy(JSON.stringify(window.__DESKTOP_EMBED_ERRORS__))
 */
(function() {
    if (window.__DESKTOP_EMBED_ERR_BOUND__) return;
    window.__DESKTOP_EMBED_ERR_BOUND__ = true;
    var MAX = 50;
    var log = window.__DESKTOP_EMBED_ERRORS__ = window.__DESKTOP_EMBED_ERRORS__ || [];

    window.addEventListener('error', function(e) {
        var msg = e && (e.message || (e.error && e.error.message));
        if (!msg) return;
        var rec = {
            message: msg,
            file: (e && e.filename) || '',
            line: (e && e.lineno) || 0,
            col: (e && e.colno) || 0,
            stack: (e && e.error && e.error.stack) || '',
            url: location.pathname + location.search,
            time: Date.now()
        };
        try { console.error('[desktop-embed]', msg, rec.file, rec.line); } catch (err) {}
        try {
            log.push(rec);
            if (log.length > MAX) log.splice(0, log.length - MAX);
        } catch (err) {}
        try {
            if (window.parent && window.parent !== window) {
                window.parent.postMessage({ type: 'embed-error', error: rec }, '*');
            }
        } catch (err) {}
    }, true);
})();

(function() {
'use strict';

function isApplyBtn(btn) {
    if (btn && btn.name === 'cbi.apply') return true;
    /* Old Lua CBI footer buttons (luci-compat) carry no name — the
       apply flag is passed via onclick="cbi_submit(this, 'cbi.apply')". */
    var oc = (btn && btn.getAttribute) ? (btn.getAttribute('onclick') || '') : '';
    return oc.indexOf('cbi.apply') !== -1;
}

function disableApplyBtn(form, btn) {
    var b = (form && form.querySelector) ? (form.querySelector('input[name="cbi.apply"]') || btn) : btn;
    if (!b || b.disabled) return;
    b.disabled = true;
    b.value = _('Applying…');
}

/* form.submit() drops the triggering button's name/value, so the
   server would not see cbi.apply. Replay it as a hidden input.
   `applyValue` is the ORIGINAL button value captured before the
   button label was changed to 'Applying…' — replaying the mutated
   label would send garbage to the server. Also force embed=1 into
   the action so the POST response renders in embedded mode (not the
   desktop shell, whose bounce script would abort the apply XHR). */
function submitWithApply(form, btn, applyValue) {
    var hidden = document.createElement('input');
    hidden.type = 'hidden';
    hidden.name = 'cbi.apply';
    hidden.value = applyValue || (btn && btn.value) || 'Save & Apply';
    form.appendChild(hidden);
    var action = form.getAttribute('action') || '';
    if (action.indexOf('embed=') === -1) {
        form.action = action + (action.indexOf('?') === -1 ? '?' : '&') + 'embed=1';
    }
    form.submit();
}

/* Find the Save & Apply button for a click target — two cases:
 *   1. the standard luci-compat class (.cbi-button-apply) is the primary
 *      signal; isApplyBtn disambiguates (name / onclick markers)
 *   2. class absent (a future luci-compat may drop it): only unambiguous
 *      markers count — the exact name, or the EXACT compat footer call
 *      pattern cbi_submit(this, 'cbi.apply') — so custom buttons that
 *      merely mention cbi.apply are never hijacked
 * cbi Button options (cert download, diagnostics…) match neither case's
 * markers and keep submitting natively. */
/* Old-LuCI apply watchdog (0.1.0-325): the 19.07 server reloads services
   inside the POST request, which can drop the response so the button stays
   on "Applying…". Pending-change count is the source of truth — when it
   hits zero the commit is durable, so reload the page ourselves. */
var applyWatch = null;
function watchApplyPending() {
    if (applyWatch) return;
    var tries = 0;
    applyWatch = setInterval(function() {
        if (++tries > 30) { clearInterval(applyWatch); applyWatch = null; return; }
        var x = new XMLHttpRequest();
        x.open('GET', '/cgi-bin/luci/admin/desktop/uci_changes', true);
        x.onload = function() {
            try {
                var j = JSON.parse(x.responseText);
                if (j && j.list && j.list.length === 0) {
                    clearInterval(applyWatch); applyWatch = null;
                    try { sessionStorage.removeItem('desktop-apply-pending'); } catch (err) {}
                    try {
                        window.parent.postMessage({ type: 'desktop-app-save', submitType: 'apply' }, location.origin);
                    } catch (err) {}
                    location.reload();
                }
            } catch (err) {}
        };
        x.send();
    }, 1000);
}

function findApplyButton(target) {
    if (!target || !target.closest) return null;
    var byClass = target.closest('.cbi-button-apply');
    if (byClass && isApplyBtn(byClass)) return byClass;
    var byMarker = target.closest(
        'input[name="cbi.apply"], button[name="cbi.apply"], ' +
        'input[onclick*="cbi_submit(this, \'cbi.apply\')"], ' +
        'button[onclick*="cbi_submit(this, \'cbi.apply\')"]'
    );
    return (byMarker && isApplyBtn(byMarker)) ? byMarker : null;
}

document.addEventListener('click', function(e) {
    var btn = findApplyButton(e.target);
    if (!btn || btn.disabled || !isApplyBtn(btn)) return;
    e.preventDefault();
    /* Old-style Lua CBI buttons (no name) carry their submit in an
       onclick attribute handler — preventDefault does not stop
       attribute handlers, so the native cbi_submit() would fire a
       second, embed-less submit whose shell response bounces the
       iframe. Stop propagation so only our controlled submit
       (embed=1 + cbi.apply) happens. */
    if (!btn.name) {
        e.stopPropagation();
        /* Remember the pending save&apply so the response page can
           fire L.ui.changes.apply() itself — the compat footer's
           luci-loaded listener reliably misses the event on
           fast-boot embed pages (see runApplyPending below). */
        try { sessionStorage.setItem('desktop-apply-pending', '1'); } catch (err) {}
        /* Old-LuCI (19.07) reloads services inside the POST request; a
           restart can drop the response and leave this button stuck on
           "Applying…" forever. Watch the server's pending-change count
           instead: once it reaches zero the commit landed, so reload the
           page ourselves. Dies with the document when the response does
           arrive normally. */
        watchApplyPending();
    }
    var applyValue = btn.value; /* capture BEFORE disableApplyBtn mutates it */
    disableApplyBtn(btn.form, btn);
    setTimeout(function() {
        if (btn.form) submitWithApply(btn.form, btn, applyValue);
    }, 120);
}, true);

document.addEventListener('submit', function(e) {
    var form = e.target;
    if (e.defaultPrevented || !form || form.tagName !== 'FORM') return;
    var sub = e.submitter;
    // Notify the desktop shell immediately so it re-checks status
    // (save/apply feedback without waiting for the poll)
    try {
        var msg = {type: 'desktop-app-save'};
        var btnCls = e.submitter ? (e.submitter.className || '') : '';
        if (/reset/.test(btnCls)) msg.submitType = 'revert';
        else if (/save/.test(btnCls)) msg.submitType = 'save';
        else if (/apply/.test(btnCls)) msg.submitType = 'apply';
        // uci apply/revert pages: shell should close this window after submit
        if (location.pathname.indexOf('/uci/') !== -1) msg.isUci = true;
        window.parent.postMessage(msg, location.origin);
    } catch (err) {}
    // Fill empty redir fields so LuCI redirects back here after
    // apply/revert instead of navigating to a blank URL
    var redir = form.querySelector('input[name="redir"]');
    if (redir && !redir.value) redir.value = window.location.href;
    // Force embed=1 into the action for ANY submit from an embedded
    // page (native submits like cbi 'Save' or uci 'Save & Apply').
    // Without it the POST response renders the desktop shell, whose
    // bounce script aborts the apply_xhr flow.
    var action = form.getAttribute('action') || '';
    if (action.indexOf('embed=') === -1) {
        form.action = action + (action.indexOf('?') === -1 ? '?' : '&') + 'embed=1';
    }
    if (!sub || !isApplyBtn(sub)) return;
    e.preventDefault();
    var applyValue = sub.value; /* capture BEFORE disableApplyBtn mutates it */
    disableApplyBtn(form, sub);
    setTimeout(function() {
        submitWithApply(form, sub, applyValue);
    }, 120);
}, true);

/* Apply-pending trigger: runs when the old-style interceptor submitted a
   save&apply (the sessionStorage flag was set by the click handler).
   Waits for the LuCI client (luci-loaded listener + 100ms poll fallback,
   because the event can fire before this script attaches on fast-boot
   embed pages), then fires L.ui.changes.apply(true). Dedupes concurrent
   triggers with an 8s window wrapper installed only while the flag
   context is active (new-style pages are unaffected). Auto-runs at load;
   exposed for tests via LuCIDesktop.cbiCompat. */
function runApplyPending() {
    var pending = false;
    try { pending = sessionStorage.getItem('desktop-apply-pending') === '1'; } catch (err) {}
    if (!pending) return;
    var done = false;
    function wrapApply() {
        try {
            if (!window.L || !L.ui || !L.ui.changes || typeof L.ui.changes.apply !== 'function') return;
            if (L.ui.changes.apply.__desktopDeduped) return;
            var _orig = L.ui.changes.apply;
            var _last = 0;
            L.ui.changes.apply = function() {
                var now = Date.now();
                if (now - _last < 8000) return;
                _last = now;
                return _orig.apply(this, arguments);
            };
            L.ui.changes.apply.__desktopDeduped = true;
        } catch (err) {}
    }
    function maybeApply() {
        if (done) return;
        try {
            if (window.L && L.ui && L.ui.changes && typeof L.ui.changes.apply === 'function') {
                done = true;
                try { sessionStorage.removeItem('desktop-apply-pending'); } catch (err) {}
                wrapApply();
                L.ui.changes.apply(true);
            }
        } catch (err) {}
    }
    document.addEventListener('luci-loaded', maybeApply);
    var tries = 0;
    var iv = setInterval(function() {
        tries++;
        if (window.L && L.loaded) {
            clearInterval(iv);
            maybeApply();
        }
        else if (tries > 100) {
            clearInterval(iv);
            done = true;
            try { sessionStorage.removeItem('desktop-apply-pending'); } catch (err) {}
        }
    }, 100);
}

runApplyPending();

window.LuCIDesktop = window.LuCIDesktop || {};
window.LuCIDesktop.cbiCompat = {
    isApplyBtn: isApplyBtn,
    disableApplyBtn: disableApplyBtn,
    submitWithApply: submitWithApply,
    runApplyPending: runApplyPending
};
})();

/* ---- Open dropdown menus escape clipping ancestors (0.1.0-512) ----
 * cbi-dropdown renders its option list as an absolutely positioned <ul>
 * inside the control, so any ancestor with overflow hidden/auto cuts it
 * off (reported: interface edit dialog → Firewall Settings →
 * "Create / Assign firewall-zone" list ended after one row). cascade.css
 * releases the clip with :has() where supported; this is the runtime
 * fallback for engines without :has() (the embedded Firefox) and for any
 * other clipping box. While a dropdown is open, ancestors whose overflow
 * is not visible get overflow: visible !important; their previous inline
 * value is restored when the dropdown closes or leaves the DOM.
 *
 * Second half: ui.js chooses above/below itself but measures before
 * layout settles and never re-checks on scroll, so on a narrow window
 * the menu could still lose its first/last rows at the frame edge.
 * fitMenu() re-measures once open (and on scroll/resize): side with room,
 * height capped to that room. */
(function() {
    if (window.__DESKTOP_DD_UNCLIP__) return;
    window.__DESKTOP_DD_UNCLIP__ = true;
    var saved = new Map();   // dropdown -> [{el, value, priority}]
    var SKIP = { HTML: 1, BODY: 1 };
    var fitTimer = null;

    function unclip(node) {
        if (saved.has(node)) return;
        var rec = [];
        var el = node.parentElement;
        while (el && !SKIP[el.tagName] && el.id !== 'modal_overlay') {
            var cs = window.getComputedStyle(el);
            if ((cs.overflowX && cs.overflowX !== 'visible') ||
                (cs.overflowY && cs.overflowY !== 'visible')) {
                rec.push({ el: el, value: el.style.getPropertyValue('overflow'), priority: el.style.getPropertyPriority('overflow') });
                el.style.setProperty('overflow', 'visible', 'important');
            }
            el = el.parentElement;
        }
        saved.set(node, rec);
    }

    function reclip(node) {
        var rec = saved.get(node);
        if (!rec) return;
        rec.forEach(function(s) {
            if (s.value) s.el.style.setProperty('overflow', s.value, s.priority);
            else s.el.style.removeProperty('overflow');
        });
        saved.delete(node);
    }

    function fitMenu(node) {
        var d = node.ownerDocument || document;
        var w = d.defaultView || window;
        var menu = node.querySelector('ul.dropdown');
        if (!menu || !node.isConnected) return;
        var vpH = d.documentElement.clientHeight || w.innerHeight || 0;
        if (!vpH) return;
        var dr = node.getBoundingClientRect();
        menu.style.removeProperty('top');
        menu.style.removeProperty('bottom');
        menu.style.removeProperty('max-height');
        menu.style.setProperty('max-height', 'none', 'important');
        var natural = menu.scrollHeight;
        menu.style.removeProperty('max-height');
        var wantH = Math.min(natural, 420, Math.round(vpH * 0.6));
        var below = vpH - dr.bottom - 8;
        var above = dr.top - 8;
        var placeBelow, room;
        if (wantH <= below) { placeBelow = true; room = wantH; }
        else if (wantH <= above) { placeBelow = false; room = wantH; }
        else if (below >= above) { placeBelow = true; room = below; }
        else { placeBelow = false; room = above; }
        room = Math.max(60, Math.floor(room));
        if (placeBelow) {
            menu.style.top = (dr.height + 1) + 'px';
        } else {
            menu.style.top = 'auto';
            menu.style.bottom = (dr.height + 1) + 'px';
        }
        menu.style.setProperty('max-height', room + 'px', 'important');
    }

    function scheduleFit(node) {
        var run = function() {
            if (!node.isConnected || !node.hasAttribute('open')) return;
            try { fitMenu(node); } catch (e) {}
        };
        if (window.requestAnimationFrame) window.requestAnimationFrame(function() { setTimeout(run, 0); });
        else setTimeout(run, 30);
    }

    function refitAll() {
        if (!saved.size) return;
        if (fitTimer) clearTimeout(fitTimer);
        fitTimer = setTimeout(function() {
            saved.forEach(function(rec, node) {
                if (node.isConnected && node.hasAttribute('open')) { try { fitMenu(node); } catch (e) {} }
            });
        }, 30);
    }

    function sync(node) {
        if (!node || !node.matches || !node.matches('.cbi-dropdown')) return;
        if (node.hasAttribute('open')) { unclip(node); scheduleFit(node); }
        else reclip(node);
    }

    function start() {
        try {
            new MutationObserver(function(muts) {
                muts.forEach(function(m) {
                    if (m.type === 'attributes' && m.attributeName === 'open') {
                        sync(m.target);
                    } else if (m.type === 'childList' && saved.size) {
                        Array.from(saved.keys()).forEach(function(n) {
                            if (!n.isConnected) reclip(n);
                        });
                    }
                });
            }).observe(document.documentElement, {
                subtree: true, attributes: true, attributeFilter: ['open'], childList: true
            });
            document.querySelectorAll('.cbi-dropdown[open]').forEach(function(n) { unclip(n); scheduleFit(n); });
            document.addEventListener('scroll', refitAll, true);
            window.addEventListener('resize', refitAll);
        } catch (e) {}
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
