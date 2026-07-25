/* Widget: Sticky Note
 *
 * Draggable note with editable text and color picker.
 * Text content persisted to UCI via WidgetManager config.
 * Saves on input, blur, and periodic 3s interval.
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
            updateInterval: 3000  // periodic save
        },
        data: {
            noteText: '',
            noteColor: '#f9e74a'
        },
        render: function(el, data) {
            if (!data.noteText) data.noteText = '';
            if (!data.noteColor) data.noteColor = '#f9e74a';

            el.setAttribute('data-mode', 'note');
            el.style.cssText = el.style.cssText +
                'width:200px;min-height:160px;' +
                'background:' + data.noteColor + ';' +
                'border-radius:4px;box-shadow:2px 2px 8px rgba(0,0,0,0.3);' +
                'padding:0;overflow:hidden;' +
                'font:13px/1.4 sans-serif;color:#222;cursor:default;';

            el.innerHTML =
                '<div class="sticky-header" style="display:flex;align-items:center;gap:4px;padding:4px 6px;' +
                'background:rgba(0,0,0,0.08);cursor:grab;user-select:none;">' +
                '<span class="sticky-title" style="flex:1;font-size:11px;font-weight:600;opacity:0.6;">Note</span>' +
                buildColorPicker(data.noteColor) +
                '<button class="sticky-del" title="Delete" style="background:none;border:none;font-size:14px;' +
                'cursor:pointer;opacity:0.5;line-height:1;padding:0 2px;">&times;</button>' +
                '</div>' +
                '<div class="sticky-body" contenteditable="true" style="padding:8px 10px;min-height:100px;' +
                'outline:none;word-wrap:break-word;white-space:pre-wrap;">' +
                escapeHTML(data.noteText) +
                '</div>';

            var body = el.querySelector('.sticky-body');
            if (body) {
                // Save on every keystroke (input event fires on any content change)
                body.addEventListener('input', function() {
                    data.noteText = body.textContent || '';
                    WidgetManager.saveConfig();
                });
                // Save on blur (user clicks away)
                body.addEventListener('blur', function() {
                    data.noteText = body.textContent || '';
                    console.log('[sticky-note] blur save: ' + data.noteText.length + ' chars');
                    WidgetManager.saveConfig();
                });
                // Focus: ensure pointer events for editing
                body.addEventListener('focus', function() {
                    el.style.pointerEvents = 'auto';
                });
                body.addEventListener('blur', function() {
                    if (data.clickThrough) el.style.pointerEvents = 'none';
                });
            }

            // Delete button
            var delBtn = el.querySelector('.sticky-del');
            if (delBtn) {
                delBtn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    console.log('[sticky-note] delete requested');
                    WidgetManager.disable('sticky-note');
                });
            }

            // Color picker
            var sel = el.querySelector('.sticky-color');
            if (sel) {
                sel.value = data.noteColor;
                sel.addEventListener('change', function(e) {
                    e.stopPropagation();
                    data.noteColor = sel.value;
                    el.style.background = data.noteColor;
                    console.log('[sticky-note] color: ' + data.noteColor);
                    WidgetManager.saveConfig();
                });
                sel.addEventListener('mousedown', function(e) { e.stopPropagation(); });
            }

            console.log('[sticky-note] rendered: text=' + data.noteText.length + ' chars color=' + data.noteColor);
        },
        // Periodic save as safety net (every 3s, only if content changed)
        update: function(el, data) {
            var body = el.querySelector('.sticky-body');
            if (!body) return;
            var current = body.textContent || '';
            if (current !== data.noteText) {
                data.noteText = current;
                console.log('[sticky-note] periodic save: ' + current.length + ' chars');
                WidgetManager.saveConfig();
            }
        },
        destroy: function(el, data) {
            // Final save before destroy
            var body = el.querySelector('.sticky-body');
            if (body) {
                data.noteText = body.textContent || '';
                WidgetManager.saveConfig();
            }
            console.log('[sticky-note] destroyed (final save: ' + (data.noteText || '').length + ' chars)');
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
