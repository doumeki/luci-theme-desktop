/* Widget: Sticky Note
 *
 * Simple model: 3 FIXED SLOTS (sticky-note-1/2/3) whose identity is the
 * slot name — shared across views. The shared store (desktop.stickysync)
 * holds each slot's ONE content + the SHOW color + closed flag:
 *   { content, activeColor, closed, opacity, clickThrough }
 * The color picker only changes which color the note is displayed in —
 * the content is never split across colors. Widget configs
 * (widgets / mobile_widgets) hold only the per-view layout
 * (x/y/w/h/mobileHidden). Closing marks the entry closed (content kept)
 * so other views hide it; re-opening clears the marker.
 */
(function() {
    'use strict';

    var COLORS = ['#f9e74a', '#f78b6e', '#7ec8a0', '#6eb5f7', '#c49bdb', '#f5a3c7', '#ffffff'];
    var COLOR_LABELS = ['Yellow', 'Coral', 'Green', 'Blue', 'Purple', 'Pink', 'White'];
    var DEFAULT_COLOR = '#f9e74a';

    // ===== Shared store (desktop.stickysync.config): { slot: {content, activeColor, closed} }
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
        var el = document.getElementById('desktop-config');
        if (el) {
            try {
                var c = JSON.parse(el.textContent);
                c.stickysync = map;
                el.textContent = JSON.stringify(c);
            } catch (e) {}
        }
    }

    // One content + one show color per slot.
    function newEntry() {
        return { content: '', activeColor: DEFAULT_COLOR };
    }

    // Legacy migration: v3/v4 stored 7 color-keyed note pages
    // (notes: {color: text}) and the color picker SWITCHED pages. The
    // simple model keeps ONE content; the color only styles it. If an old
    // entry is found, keep the content of the color that was showing.
    function migrateEntry(e) {
        if (e && e.notes && !e.content) {
            var text = '';
            if (e.activeColor && e.notes[e.activeColor] != null) {
                text = e.notes[e.activeColor];
            } else {
                for (var i = 0; i < COLORS.length && !text; i++) {
                    if (e.notes[COLORS[i]]) text = e.notes[COLORS[i]];
                }
            }
            e.content = text;
            delete e.notes;
            return true;
        }
        return false;
    }

    // Ensure the slot has a shared entry (idempotent).
    function ensureEntry(slot, api) {
        var map = getSyncMap();
        if (!map[slot]) {
            map[slot] = newEntry();
            writeSyncMap(map);
        } else if (migrateEntry(map[slot])) {
            writeSyncMap(map);
        }
        return map[slot];
    }

    WidgetManager.register({
        id: 'sticky-note',
        name: _('Sticky Note'),
        multi: true,
        maxInstances: 3,   // 3 fixed slots — the product design
        clearable: true,
        // Style fields that live in the SHARED stickysync entry (every
        // view shows the same opacity/clickThrough). Size (w/h), scale
        // and position (x/y) stay per-view.
        sharedKeys: ['opacity', 'clickThrough'],
        defaults: {
            x: 60, y: 120,
            opacity: 0.88,
            clickThrough: false,
            scale: 1.0,
            updateInterval: 3000
        },
        data: {
            w: 200,
            h: 160,
            mobileHidden: false   // per-view: hide on small screens only
        },
        options: {
            mobileHidden: { label: _('Hide on mobile'), type: 'checkbox', default: false }
        },
        render: function(el, data, api) {
            if (data.w === undefined) data.w = 200;
            if (data.h === undefined) data.h = 160;
            if (data.mobileHidden === undefined) data.mobileHidden = false;

            var slot = api.instanceId;   // 'sticky-note-N' — the identity

            // Globally closed (on another view) → drop the local instance.
            var m0 = getSyncMap();
            if (m0[slot] && m0[slot].closed) {
                try { api.disable(); } catch (e) {}
                return;
            }

            // Hide-on-mobile is a per-view flag: the note stays fully
            // functional and visible on the other view.
            if (LuCIDesktop && typeof LuCIDesktop.isMobile === 'function' &&
                LuCIDesktop.isMobile() && data.mobileHidden) {
                el.style.display = 'none';
                el.innerHTML = '';
                return;
            }
            el.style.display = '';

            var entry = ensureEntry(slot, api);
            var c = entry.activeColor || DEFAULT_COLOR;
            var text = entry.content || '';

            var num = (slot || '').replace('sticky-note-', '') || '1';
            var title = _('Sticky ') + num;

            el.setAttribute('data-mode', 'note');
            el.style.cssText = el.style.cssText +
                'width:' + data.w + 'px;min-height:' + data.h + 'px;' +
                'background:' + c + ';' +
                'border-radius:4px;box-shadow:2px 2px 8px rgba(0,0,0,0.3);' +
                'padding:0;overflow:hidden;' +
                'font:13px/1.4 sans-serif;color:#222;cursor:default;';

            // Shared style (opacity/clickThrough live in the stickysync
            // entry, not in the per-view config): apply here so a note
            // rendered on ANY view looks the same.
            if (entry.opacity !== undefined) {
                el.style.setProperty('--widget-bg-alpha', entry.opacity);
                el.setAttribute('data-opacity', entry.opacity);
            }
            if (entry.clickThrough !== undefined) {
                el.style.pointerEvents = entry.clickThrough ? 'none' : 'auto';
            }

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
                '<div class="sticky-resize" style="position:absolute;bottom:0;right:0;width:14px;height:14px;' +
                'cursor:nwse-resize;opacity:0.3;' +
                'background:linear-gradient(135deg,transparent 50%,rgba(0,0,0,0.4) 50%);"></div>';

            // ===== Save helper (writes the slot's ONE shared content) =====
            var body = el.querySelector('.sticky-body');
            var save = function() {
                if (!body) return;
                var map = getSyncMap();
                var e = map[slot] || newEntry();
                e.content = body.textContent || '';
                map[slot] = e;
                writeSyncMap(map);
            };

            if (body) {
                body.addEventListener('input', save);
                body.addEventListener('blur', function() { save(); });
                body.addEventListener('focus', function() { el.style.pointerEvents = 'auto'; });
                body.addEventListener('blur', function() {
                    if (data.clickThrough) el.style.pointerEvents = 'none';
                });
            }

            // ===== Close button (✕ marks closed; content kept) =====
            var delBtn = el.querySelector('.sticky-del');
            if (delBtn) {
                delBtn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    api.disable();
                });
            }

            // ===== Color picker: only changes the SHOW color — the note's
            // content stays untouched (one content per slot) =====
            var sel = el.querySelector('.sticky-color');
            if (sel) {
                sel.value = c;
                sel.addEventListener('change', function(e) {
                    e.stopPropagation();
                    var map = getSyncMap();
                    var en = map[slot] || newEntry();
                    en.content = (body && body.textContent) || en.content || '';
                    en.activeColor = sel.value;
                    map[slot] = en;
                    writeSyncMap(map);
                    api.rerender();
                });
                sel.addEventListener('mousedown', function(e) { e.stopPropagation(); });
            }

            // ===== Resize handle (size stays per-view) — mouse + touch =====
            var resizeHandle = el.querySelector('.sticky-resize');
            if (resizeHandle) {
                var resizeState = null;
                var beginResize = function(cx, cy) {
                    resizeState = { startX: cx, startY: cy, startW: data.w, startH: data.h };
                    el.style.pointerEvents = 'auto';
                };
                var moveResize = function(cx, cy) {
                    if (!resizeState) return;
                    var dw = cx - resizeState.startX;
                    var dh = cy - resizeState.startY;
                    data.w = Math.max(140, resizeState.startW + dw);
                    data.h = Math.max(100, resizeState.startH + dh);
                    el.style.width = data.w + 'px';
                    el.style.minHeight = data.h + 'px';
                };
                var endResize = function() {
                    if (!resizeState) return;
                    resizeState = null;
                    if (data.clickThrough) el.style.pointerEvents = 'none';
                    if (api && api.saveConfig) api.saveConfig();
                };
                resizeHandle.addEventListener('mousedown', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    beginResize(e.clientX, e.clientY);
                    var onMove = function(ev) { moveResize(ev.clientX, ev.clientY); };
                    var onUp = function() {
                        document.removeEventListener('mousemove', onMove);
                        document.removeEventListener('mouseup', onUp);
                        endResize();
                    };
                    document.addEventListener('mousemove', onMove);
                    document.addEventListener('mouseup', onUp);
                });
                resizeHandle.addEventListener('touchstart', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.touches.length !== 1) return;
                    beginResize(e.touches[0].clientX, e.touches[0].clientY);
                }, { passive: false });
                resizeHandle.addEventListener('touchmove', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    moveResize(e.touches[0].clientX, e.touches[0].clientY);
                }, { passive: false });
                resizeHandle.addEventListener('touchend', endResize);
                resizeHandle.addEventListener('touchcancel', endResize);
            }
        },
        update: function(el, data, api) {
            var body = el.querySelector('.sticky-body');
            if (!body || !api.instanceId) return;
            var map = getSyncMap();
            var entry = map[api.instanceId];
            if (!entry) return;
            var current = body.textContent || '';
            if (current !== (entry.content || '')) {
                entry.content = current;
                map[api.instanceId] = entry;
                writeSyncMap(map);
            }
        },
        destroy: function(el, data, api) {
            // Content is written on every input/blur — nothing to flush.
        },
        onEnable: function(inst) {
            // Re-opening clears the global closed marker so other views
            // reconcile the note back.
            if (!inst || !inst.id) return;
            var map = getSyncMap();
            var e = map[inst.id];
            if (e && e.closed) {
                delete e.closed;
                map[inst.id] = e;
                writeSyncMap(map);
            }
        },
        onDisable: function(inst) {
            // ✕ / toggle-off keeps the content (original design: "X closes,
            // data preserved") and marks the note closed GLOBALLY — other
            // views hide it instead of resurrecting it.
            if (!inst || !inst.id) return;
            var map = getSyncMap();
            var e = map[inst.id];
            if (e) { e.closed = true; map[inst.id] = e; writeSyncMap(map); }
        },
        onClear: function(cfg) {
            // The ONLY way to permanently delete a slot's content.
            if (!cfg || !cfg.id) return;
            var map = getSyncMap();
            if (map[cfg.id]) {
                delete map[cfg.id];
                writeSyncMap(map);
            }
        },
        restoreShared: function(inst) {
            // Pull shared style (opacity/clickThrough) from the stickysync
            // entry into this instance BEFORE render — every view must show
            // the same style even when the note was last styled elsewhere.
            if (!inst || !inst.id) return;
            var map = getSyncMap();
            var e = map[inst.id];
            if (!e) return;
            if (e.opacity !== undefined && inst.opacity !== e.opacity) {
                inst.opacity = e.opacity;
                inst.el.style.setProperty('--widget-bg-alpha', e.opacity);
                inst.el.setAttribute('data-opacity', e.opacity);
            }
            if (e.clickThrough !== undefined && inst.clickThrough !== e.clickThrough) {
                inst.clickThrough = e.clickThrough;
                inst.el.style.pointerEvents = e.clickThrough ? 'none' : 'auto';
            }
        },
        onStyleChange: function(inst, key, value) {
            // Forward a shared style change (setOpacity/setClickThrough)
            // into the stickysync entry so all views agree.
            if (!inst || !inst.id) return;
            var map = getSyncMap();
            var e = map[inst.id];
            if (!e) { e = newEntry(); map[inst.id] = e; }
            e[key] = value;
            map[inst.id] = e;
            writeSyncMap(map);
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

    // ===== Lightweight view sync (replaces the v3 reconcile) =====
    // Fixed 3 slots; the shared entry's closed flag IS the global open
    // state. On view load: create instances for OPEN slots missing here,
    // remove instances whose slot is CLOSED globally.
    function syncSlots() {
        if (!window.WidgetManager || !WidgetManager.registry['sticky-note']) return false;
        var map = getSyncMap();
        var changed = false;
        for (var n = 1; n <= 3; n++) {
            var iid = 'sticky-note-' + n;
            var entry = map[iid];
            var inst = WidgetManager.instances[iid];
            if (entry && entry.closed && inst) {
                try { WidgetManager.disable(iid); changed = true; } catch (e) {}
            } else if (entry && !entry.closed && !inst) {
                // Globally open but absent here → create. Local preserved
                // config (if any) is only a layout cache: enable({id}) picks
                // it up and restores the saved position/size. A note
                // re-opened on another view must reappear here too.
                try {
                    WidgetManager.enable('sticky-note', {
                        id: iid,
                        data: { w: 200, h: 160 },
                        x: 60 + (n - 1) * 40,
                        y: 120 + (n - 1) * 40
                    }, false);
                    changed = true;
                } catch (e) {}
            }
        }
        return changed;
    }

    var _attempts = 0;
    function trySync() {
        if (!window.WidgetManager || !WidgetManager.instances) {
            if (++_attempts < 20) setTimeout(trySync, 500);
            return;
        }
        syncSlots();
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function() { setTimeout(trySync, 2500); });
    } else {
        setTimeout(trySync, 2500);
    }
})();
