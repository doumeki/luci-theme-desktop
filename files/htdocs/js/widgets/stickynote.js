/* Widget: Sticky Note
 *
 * Multi-instance (max 3) notes with a color picker per note.
 * CONTENT + COLOR are device-independent: each note has a sharedId that
 * maps into the shared "stickysync" store (desktop.stickysync.config),
 * so a note's text and look follow the user across desktop and mobile.
 * POSITION + SIZE + mobileHidden stay per-device in the widget config.
 * The old per-device data.notes map is migrated into the shared store on
 * first render (idempotent — data.sharedId is the migration marker).
 */
(function() {
    'use strict';

    var COLORS = ['#f9e74a', '#f78b6e', '#7ec8a0', '#6eb5f7', '#c49bdb', '#f5a3c7', '#ffffff'];
    var COLOR_LABELS = ['Yellow', 'Coral', 'Green', 'Blue', 'Purple', 'Pink', 'White'];

    // ===== Shared store (device-independent content + color) =====
    function getSyncMap() {
        try {
            var el = document.getElementById('desktop-config');
            if (!el) return {};
            var c = JSON.parse(el.textContent);
            return (c && typeof c.stickysync === 'object' && c.stickysync) ? c.stickysync : {};
        } catch (e) { return {}; }
    }

    function writeSyncMap(map) {
        if (window.LuCIDesktop && typeof LuCIDesktop.saveDesktopSection === 'function') {
            LuCIDesktop.saveDesktopSection('stickysync', map);
        }
        // Keep the in-page config in sync so this session sees the change
        // immediately (a full reload would pick it up from UCI anyway).
        var el = document.getElementById('desktop-config');
        if (el) {
            try {
                var c = JSON.parse(el.textContent);
                c.stickysync = map;
                el.textContent = JSON.stringify(c);
            } catch (e) {}
        }
    }

    // Ensure the instance has a sharedId + shared entry; migrate the legacy
    // per-device notes on first sight (idempotent).
    function ensureSync(data, api) {
        var map = getSyncMap();
        if (!data.sharedId) {
            data.sharedId = 'sn-' + Date.now().toString(36) + '-' +
                            Math.random().toString(36).slice(2, 8);
            var legacy = (data.notes && data.activeColor) ? (data.notes[data.activeColor] || '') : '';
            map[data.sharedId] = {
                content: legacy,
                color: data.activeColor || '#f9e74a'
            };
            writeSyncMap(map);
            if (api && api.saveConfig) api.saveConfig();   // persist sharedId
        } else if (!map[data.sharedId]) {
            // Shared entry vanished (e.g. removed on the other device but
            // this instance survived) — re-seed it so the note isn't empty.
            map[data.sharedId] = { content: '', color: '#f9e74a' };
            writeSyncMap(map);
        }
        return map;
    }

    WidgetManager.register({
        id: 'sticky-note',
        name: _('Sticky Note'),
        multi: true,
        // Instance count follows the shared store, not a fixed slot limit:
        // existence syncs across devices (a note created on the other
        // view/device appears here via reconcile), so a hard cap of 3
        // silently swallowed reconcile-created instances (enable() just
        // returns). 99 is effectively unbounded for notes.
        maxInstances: 99,
        // Holds user content — the only widget that keeps a "Clear data"
        // button (WM's default is clearable:false, opt-in here)
        clearable: true,
        defaults: {
            x: 60, y: 120,
            opacity: 0.88,
            clickThrough: false,
            scale: 1.0,
            updateInterval: 3000   // legacy field (normalized to top-level by register)
        },
        data: {
            sharedId: null,   // link into the shared stickysync store
            w: 200,
            h: 160,
            mobileHidden: false   // per-device: hide on small screens only
        },
        options: {
            mobileHidden: { label: _('Hide on mobile'), type: 'checkbox', default: false }
        },
        render: function(el, data, api) {
            if (data.w === undefined) data.w = 200;
            if (data.h === undefined) data.h = 160;
            if (data.mobileHidden === undefined) data.mobileHidden = false;

            // Hide-on-mobile is a per-device flag: the note stays fully
            // functional and visible on the other device.
            if (LuCIDesktop && typeof LuCIDesktop.isMobile === 'function' &&
                LuCIDesktop.isMobile() && data.mobileHidden) {
                el.style.display = 'none';
                el.innerHTML = '';
                return;
            }
            el.style.display = '';

            var map = ensureSync(data, api);
            var entry = map[data.sharedId] || { content: '', color: '#f9e74a' };
            var c = entry.color || '#f9e74a';
            var text = entry.content || '';

            // Instance label from the api context (e.g. sticky-note-2 → "Sticky 2")
            var num = (api.instanceId || '').replace('sticky-note-', '') || '1';
            var title = _('Sticky ') + num;

            el.setAttribute('data-mode', 'note');
            el.style.cssText = el.style.cssText +
                'width:' + data.w + 'px;min-height:' + data.h + 'px;' +
                'background:' + c + ';' +
                'border-radius:4px;box-shadow:2px 2px 8px rgba(0,0,0,0.3);' +
                'padding:0;overflow:hidden;' +
                'font:13px/1.4 sans-serif;color:#222;cursor:default;';

            el.innerHTML =
                '<div class="sticky-header" style="display:flex;align-items:center;gap:4px;padding:4px 6px;' +
                'background:rgba(0,0,0,0.08);cursor:grab;user-select:none;">' +
                '<span class="sticky-title" style="flex:1;font-size:11px;font-weight:600;opacity:0.6;">' + title + '</span>' +
                buildColorPicker(c) +
                '<button class="sticky-del" title="' + _('Close') + '" style="background:none;border:none;' +
                'font-size:14px;cursor:pointer;opacity:0.5;line-height:1;padding:0 2px;">&times;</button>' +
                '</div>' +
                '<div class="sticky-body" contenteditable="true" style="padding:8px 10px;min-height:100px;' +
                'outline:none;word-wrap:break-word;white-space:pre-wrap;">' +
                escapeHTML(text) +
                '</div>' +
                // Resize handle
                '<div class="sticky-resize" style="position:absolute;bottom:0;right:0;width:14px;height:14px;' +
                'cursor:nwse-resize;opacity:0.3;' +
                'background:linear-gradient(135deg,transparent 50%,rgba(0,0,0,0.4) 50%);"></div>';

            // ===== Save helper (writes the SHARED entry) =====
            var body = el.querySelector('.sticky-body');
            var save = function() {
                if (!body) return;
                var map2 = getSyncMap();
                map2[data.sharedId] = map2[data.sharedId] || { content: '', color: c };
                map2[data.sharedId].content = body.textContent || '';
                writeSyncMap(map2);
            };

            if (body) {
                body.addEventListener('input', save);
                body.addEventListener('blur', function() {
                    save();
                });
                body.addEventListener('focus', function() { el.style.pointerEvents = 'auto'; });
                body.addEventListener('blur', function() {
                    if (data.clickThrough) el.style.pointerEvents = 'none';
                });
            }

            // ===== Close button (deletes the shared entry via onDisable) =====
            var delBtn = el.querySelector('.sticky-del');
            if (delBtn) {
                delBtn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    api.disable();
                });
            }

            // ===== Color picker (color is shared too) =====
            var sel = el.querySelector('.sticky-color');
            if (sel) {
                sel.value = c;
                sel.addEventListener('change', function(e) {
                    e.stopPropagation();
                    var map3 = getSyncMap();
                    map3[data.sharedId] = map3[data.sharedId] || { content: '', color: c };
                    map3[data.sharedId].color = sel.value;
                    writeSyncMap(map3);
                    // Re-render through the official API — not a registry
                    // self-lookup (widgets never hardcode their own typeId)
                    api.rerender();
                });
                sel.addEventListener('mousedown', function(e) { e.stopPropagation(); });
            }

            // ===== Resize handle (size stays per-device) =====
            var resizeHandle = el.querySelector('.sticky-resize');
            if (resizeHandle) {
                var resizeState = null;
                resizeHandle.addEventListener('mousedown', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    resizeState = { startX: e.clientX, startY: e.clientY, startW: data.w, startH: data.h };
                    el.style.pointerEvents = 'auto';
                });
                document.addEventListener('mousemove', function(e) {
                    if (!resizeState) return;
                    var dw = e.clientX - resizeState.startX;
                    var dh = e.clientY - resizeState.startY;
                    data.w = Math.max(140, resizeState.startW + dw);
                    data.h = Math.max(100, resizeState.startH + dh);
                    el.style.width = data.w + 'px';
                    el.style.minHeight = data.h + 'px';
                });
                document.addEventListener('mouseup', function() {
                    if (!resizeState) return;
                    resizeState = null;
                    if (data.clickThrough) el.style.pointerEvents = 'none';
                    if (api && api.saveConfig) api.saveConfig();
                });
            }
        },
        update: function(el, data, api) {
            var body = el.querySelector('.sticky-body');
            if (!body || !data.sharedId) return;
            var map = getSyncMap();
            var entry = map[data.sharedId];
            if (!entry) return;
            var current = body.textContent || '';
            if (current !== (entry.content || '')) {
                entry.content = current;
                writeSyncMap(map);
            }
        },
        destroy: function(el, data, api) {
            // Content is written to the shared store on every input/blur —
            // nothing to flush here.
        },
        onDisable: function(inst) {
            // Deleting the note removes its shared entry too — the note is
            // gone on every device (content sync = instance sync).
            if (!inst || !inst.data || !inst.data.sharedId) return;
            var map = getSyncMap();
            if (map[inst.data.sharedId]) {
                delete map[inst.data.sharedId];
                writeSyncMap(map);
            }
        }
    });

    function buildColorPicker(current) {
        var h = '<select class="sticky-color" style="font-size:10px;padding:1px 2px;' +
            'background:rgba(255,255,255,0.5);border:1px solid rgba(0,0,0,0.15);' +
            'border-radius:2px;cursor:pointer;max-width:60px;">';
        COLORS.forEach(function(c, i) {
            h += '<option value="' + c + '"' + (c === current ? ' selected' : '') +
                 ' style="background:' + c + ';">' + _(COLOR_LABELS[i]) + '</option>';
        });
        h += '</select>';
        return h;
    }

    function escapeHTML(s) {
        var d = document.createElement('div');
        d.textContent = s;
        return d.innerHTML;
    }

    // ===== Cross-device instance reconcile =====
    // Existence syncs too (plan A): every shared entry gets a local
    // instance here (auto-created with a default position), and a local
    // instance whose shared entry vanished (deleted on the other device)
    // is removed. Position/size of auto-created notes are defaults — the
    // user arranges them per device.
    function reconcileSync() {
        if (!window.WidgetManager || !WidgetManager.registry['sticky-note']) return false;
        var map = getSyncMap();
        var have = {};
        WidgetManager._instancesOf('sticky-note').forEach(function(iid) {
            var inst = WidgetManager.instances[iid];
            if (inst && inst.data && inst.data.sharedId) have[inst.data.sharedId] = iid;
        });
        var changed = false;
        // 1) shared entries without a local instance → create one
        var order = 0;
        Object.keys(map).forEach(function(sid) {
            if (have[sid]) return;
            var entry = map[sid] || {};
            // enable() reads instance fields from cfg.data (not the top
            // level) — a top-level sharedId silently vanished, the new
            // instance re-migrated into a FRESH sharedId on render, and
            // the entry count grew forever without ever matching.
            var cfg = {
                data: {
                    sharedId: sid,
                    w: entry.w || 200,
                    h: entry.h || 160
                },
                x: 60 + order * 24,
                y: 120 + order * 24
            };
            try {
                WidgetManager.enable('sticky-note', cfg, false);
                have[sid] = true;
                changed = true;
            } catch (e) {}
            order++;
        });
        // 2) local instances whose shared entry is gone → remove (the
        //    note was deleted on the other device)
        WidgetManager._instancesOf('sticky-note').forEach(function(iid) {
            var inst = WidgetManager.instances[iid];
            if (inst && inst.data && inst.data.sharedId && !map[inst.data.sharedId]) {
                try { WidgetManager.disable(iid); changed = true; } catch (e) {}
            }
        });
        return changed;
    }

    // Run after the widget config has loaded (DOMContentLoaded + a beat);
    // retry briefly in case the page is still booting the widget layer.
    var _attempts = 0;
    function tryReconcile() {
        if (!window.WidgetManager || !WidgetManager.instances) {
            if (++_attempts < 20) setTimeout(tryReconcile, 500);
            return;
        }
        reconcileSync();
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function() { setTimeout(tryReconcile, 2500); });
    } else {
        setTimeout(tryReconcile, 2500);
    }
})();
