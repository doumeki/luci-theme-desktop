/* Widget: Sticky Note
 *
 * 7 colored notes with independent text content.
 * Color picker switches between notes. X button closes (disables) widget
 * but data is preserved — re-enable from Widget Settings to restore.
 * "Clear data" button in Widget Settings permanently deletes all notes.
 */
(function() {
    'use strict';

    var COLORS = ['#f9e74a', '#f78b6e', '#7ec8a0', '#6eb5f7', '#c49bdb', '#f5a3c7', '#ffffff'];
    var COLOR_LABELS = ['Yellow', 'Coral', 'Green', 'Blue', 'Purple', 'Pink', 'White'];

    WidgetManager.register({
        id: 'sticky-note',
        name: 'Sticky Note',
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
                '<button class="sticky-del" title="Close" style="background:none;border:none;' +
                'font-size:14px;cursor:pointer;opacity:0.5;line-height:1;padding:0 2px;">&times;</button>' +
                '</div>' +
                '<div class="sticky-body" contenteditable="true" style="padding:8px 10px;min-height:100px;' +
                'outline:none;word-wrap:break-word;white-space:pre-wrap;">' +
                escapeHTML(text) +
                '</div>';

            var body = el.querySelector('.sticky-body');

            var save = function() {
                if (body) data.notes[data.activeColor] = body.textContent || '';
                WidgetManager.saveConfig();
            };

            if (body) {
                body.addEventListener('input', save);
                body.addEventListener('blur', function() {
                    save();
                    console.log('[sticky-note] blur save: color=' + data.activeColor +
                                ' len=' + (data.notes[data.activeColor] || '').length);
                });
                body.addEventListener('focus', function() { el.style.pointerEvents = 'auto'; });
                body.addEventListener('blur', function() {
                    if (data.clickThrough) el.style.pointerEvents = 'none';
                });
            }

            // X button: close this instance, data preserved in _preservedConfigs
            var instanceId = el.getAttribute('data-widget-id');
            var delBtn = el.querySelector('.sticky-del');
            if (delBtn) {
                delBtn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    console.log('[sticky-note] close ' + instanceId + ' — data preserved');
                    WidgetManager.disable(instanceId);
                });
            }

            // Color picker: save current note, switch to another color
            var sel = el.querySelector('.sticky-color');
            if (sel) {
                sel.value = data.activeColor;
                sel.addEventListener('change', function(e) {
                    e.stopPropagation();
                    if (body) data.notes[data.activeColor] = body.textContent || '';
                    data.activeColor = sel.value;
                    var newText = data.notes[data.activeColor] || '';
                    console.log('[sticky-note] switch: ' + data.activeColor + ' len=' + newText.length);
                    WidgetManager.registry['sticky-note'].render.call(
                        WidgetManager.registry['sticky-note'], el, data);
                });
                sel.addEventListener('mousedown', function(e) { e.stopPropagation(); });
            }

            console.log('[sticky-note] rendered: color=' + data.activeColor +
                        ' notes=' + Object.keys(data.notes).length + ' text_len=' + text.length);
        },
        update: function(el, data) {
            var body = el.querySelector('.sticky-body');
            if (!body) return;
            var current = body.textContent || '';
            var saved = data.notes[data.activeColor] || '';
            if (current !== saved) {
                data.notes[data.activeColor] = current;
                console.log('[sticky-note] periodic save: ' + current.length + ' chars');
                WidgetManager.saveConfig();
            }
        },
        destroy: function(el, data) {
            var body = el.querySelector('.sticky-body');
            if (body) data.notes[data.activeColor] = body.textContent || '';
            console.log('[sticky-note] destroy — notes=' + Object.keys(data.notes || {}).length);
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
