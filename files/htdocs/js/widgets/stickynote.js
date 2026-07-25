/* Widget: Sticky Note
 *
 * 7 colored sticky notes, each with independent text content.
 * Color picker switches between notes. Close hides, not deletes.
 * All data persisted to UCI via WidgetManager.
 */
(function() {
    'use strict';

    var COLORS = ['#f9e74a', '#f78b6e', '#7ec8a0', '#6eb5f7', '#c49bdb', '#f5a3c7', '#ffffff'];
    var COLOR_LABELS = ['Yellow', 'Coral', 'Green', 'Blue', 'Purple', 'Pink', 'White'];

    WidgetManager.register({
        id: 'sticky-note',
        name: 'Sticky Note',
        defaults: {
            x: 60, y: 120,
            opacity: 0.88,
            clickThrough: false,
            scale: 1.0,
            updateInterval: 3000
        },
        data: {
            // notes: { '#f9e74a': 'text', '#f78b6e': 'text', ... }
            notes: {},
            activeColor: '#f9e74a'
        },
        render: function(el, data) {
            if (!data.notes) data.notes = {};
            if (!data.activeColor) data.activeColor = '#f9e74a';
            var c = data.activeColor;
            var text = data.notes[c] || '';

            el.setAttribute('data-mode', 'note');
            el.style.cssText = el.style.cssText +
                'width:200px;min-height:160px;' +
                'background:' + c + ';' +
                'border-radius:4px;box-shadow:2px 2px 8px rgba(0,0,0,0.3);' +
                'padding:0;overflow:hidden;' +
                'font:13px/1.4 sans-serif;color:#222;cursor:default;';

            el.innerHTML =
                '<div class="sticky-header" style="display:flex;align-items:center;gap:4px;padding:4px 6px;' +
                'background:rgba(0,0,0,0.08);cursor:grab;user-select:none;">' +
                '<span class="sticky-title" style="flex:1;font-size:11px;font-weight:600;opacity:0.6;">Note</span>' +
                buildColorPicker(c) +
                '<button class="sticky-close" title="Hide" style="background:none;border:none;font-size:14px;' +
                'cursor:pointer;opacity:0.5;line-height:1;padding:0 2px;">&times;</button>' +
                '</div>' +
                '<div class="sticky-body" contenteditable="true" style="padding:8px 10px;min-height:100px;' +
                'outline:none;word-wrap:break-word;white-space:pre-wrap;">' +
                escapeHTML(text) +
                '</div>';

            // Save helper
            var save = function() {
                var body = el.querySelector('.sticky-body');
                if (body) {
                    data.notes[data.activeColor] = body.textContent || '';
                }
                WidgetManager.saveConfig();
            };

            var body = el.querySelector('.sticky-body');
            if (body) {
                body.addEventListener('input', save);
                body.addEventListener('blur', function() {
                    save();
                    console.log('[sticky-note] blur save: color=' + data.activeColor +
                                ' len=' + (data.notes[data.activeColor] || '').length);
                });
                body.addEventListener('focus', function() {
                    el.style.pointerEvents = 'auto';
                });
                body.addEventListener('blur', function() {
                    if (data.clickThrough) el.style.pointerEvents = 'none';
                });
            }

            // Close button = hide, not delete. Widget stays in instances, data persists.
            var closeBtn = el.querySelector('.sticky-close');
            if (closeBtn) {
                closeBtn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    el.style.display = 'none';
                    data._hidden = true;
                    WidgetManager.saveConfig();
                    console.log('[sticky-note] hidden — data preserved, notes=' +
                                Object.keys(data.notes || {}).length);
                });
            }

            // Color picker: save current note, then switch to another color
            var sel = el.querySelector('.sticky-color');
            if (sel) {
                sel.value = data.activeColor;
                sel.addEventListener('change', function(e) {
                    e.stopPropagation();
                    // Save current note before switching
                    var body = el.querySelector('.sticky-body');
                    if (body) data.notes[data.activeColor] = body.textContent || '';

                    // Switch to new color
                    data.activeColor = sel.value;
                    var newText = data.notes[data.activeColor] || '';
                    console.log('[sticky-note] switch: ' + data.activeColor +
                                ' len=' + newText.length);
                    // Re-render with new color's content
                    WidgetManager.registry['sticky-note'].render.call(
                        WidgetManager.registry['sticky-note'], el, data);
                });
                sel.addEventListener('mousedown', function(e) { e.stopPropagation(); });
            }

            console.log('[sticky-note] rendered: color=' + data.activeColor +
                        ' notes=' + Object.keys(data.notes).length +
                        ' text_len=' + text.length);
        },
        update: function(el, data) {
            // Periodic save: pick up any unsaved content
            var body = el.querySelector('.sticky-body');
            if (!body) return;
            var current = body.textContent || '';
            var saved = data.notes[data.activeColor] || '';
            if (current !== saved) {
                data.notes[data.activeColor] = current;
                console.log('[sticky-note] periodic save: color=' + data.activeColor +
                            ' len=' + current.length);
                WidgetManager.saveConfig();
            }
        },
        destroy: function(el, data) {
            // Final save before widget is disabled (close or settings toggle)
            var body = el.querySelector('.sticky-body');
            if (body) {
                data.notes[data.activeColor] = body.textContent || '';
                WidgetManager.saveConfig();
            }
            console.log('[sticky-note] destroyed — notes saved: ' +
                        Object.keys(data.notes || {}).length + ' colors');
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
