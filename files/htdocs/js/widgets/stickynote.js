/* Widget: Sticky Note
 *
 * 3 sticky note slots (1/2/3), each with 7 colored independent notes.
 * Color picker switches between notes. X closes, data preserved.
 * Free-form resize by dragging bottom-right corner.
 */
(function() {
    'use strict';

    var COLORS = ['#f9e74a', '#f78b6e', '#7ec8a0', '#6eb5f7', '#c49bdb', '#f5a3c7', '#ffffff'];
    var COLOR_LABELS = [_('Yellow'), _('Coral'), _('Green'), _('Blue'), _('Purple'), _('Pink'), _('White')];

    WidgetManager.register({
        id: 'sticky-note',
        name: _('Sticky Note'),
        multi: true,
        maxInstances: 3,
        defaults: {
            x: 60, y: 120,
            opacity: 0.88,
            clickThrough: false,
            scale: 1.0,
            updateInterval: 3000
        },
        data: {
            notes: {},
            activeColor: '#f9e74a',
            w: 200,
            h: 160
        },
        render: function(el, data) {
            if (!data.notes) data.notes = {};
            if (!data.activeColor) data.activeColor = '#f9e74a';
            if (!data.w) data.w = 200;
            if (!data.h) data.h = 160;
            var c = data.activeColor;
            var text = data.notes[c] || '';

            // Instance label from ID (e.g. sticky-note-2 → "Sticky 2")
            var iid = el.getAttribute('data-widget-id') || '';
            var num = iid.replace('sticky-note-', '') || '1';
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

            // ===== Save helper =====
            var body = el.querySelector('.sticky-body');
            var save = function() {
                if (body) data.notes[data.activeColor] = body.textContent || '';
                WidgetManager.saveConfig();
            };

            if (body) {
                body.addEventListener('input', save);
                body.addEventListener('blur', function() {
                    save();
                    console.log('[sticky-note] ' + num + ' blur save: color=' + data.activeColor +
                                ' len=' + (data.notes[data.activeColor] || '').length);
                });
                body.addEventListener('focus', function() { el.style.pointerEvents = 'auto'; });
                body.addEventListener('blur', function() {
                    if (data.clickThrough) el.style.pointerEvents = 'none';
                });
            }

            // ===== Close button =====
            var delBtn = el.querySelector('.sticky-del');
            if (delBtn) {
                delBtn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    console.log('[sticky-note] ' + num + ' closed — data preserved');
                    WidgetManager.disable(iid);
                });
            }

            // ===== Color picker =====
            var sel = el.querySelector('.sticky-color');
            if (sel) {
                sel.value = data.activeColor;
                sel.addEventListener('change', function(e) {
                    e.stopPropagation();
                    if (body) data.notes[data.activeColor] = body.textContent || '';
                    data.activeColor = sel.value;
                    var newText = data.notes[data.activeColor] || '';
                    console.log('[sticky-note] ' + num + ' switch: ' + data.activeColor + ' len=' + newText.length);
                    WidgetManager.registry['sticky-note'].render.call(
                        WidgetManager.registry['sticky-note'], el, data);
                });
                sel.addEventListener('mousedown', function(e) { e.stopPropagation(); });
            }

            // ===== Resize handle =====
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
                    save();
                    console.log('[sticky-note] ' + num + ' resized: ' + data.w + 'x' + data.h);
                });
            }

            console.log('[sticky-note] ' + num + ' rendered: color=' + data.activeColor +
                        ' notes=' + Object.keys(data.notes).length + ' text=' + text.length + ' size=' + data.w + 'x' + data.h);
        },
        update: function(el, data) {
            var body = el.querySelector('.sticky-body');
            if (!body) return;
            var current = body.textContent || '';
            var saved = data.notes[data.activeColor] || '';
            if (current !== saved) {
                data.notes[data.activeColor] = current;
                WidgetManager.saveConfig();
            }
        },
        destroy: function(el, data) {
            var body = el.querySelector('.sticky-body');
            if (body) data.notes[data.activeColor] = body.textContent || '';
        }
    });

    function buildColorPicker(current) {
        var h = '<select class="sticky-color" style="font-size:10px;padding:1px 2px;' +
            'background:rgba(255,255,255,0.5);border:1px solid rgba(0,0,0,0.15);' +
            'border-radius:2px;cursor:pointer;max-width:60px;">';
        COLORS.forEach(function(c, i) {
            h += '<option value="' + c + '"' + (c === current ? ' selected' : '') +
                 ' style="background:' + c + ';">' + COLOR_LABELS[i] + '</option>';
        });
        h += '</select>';
        return h;
    }

    function escapeHTML(s) {
        var d = document.createElement('div');
        d.textContent = s;
        return d.innerHTML;
    }
})();
