/* Desktop Theme - Widget Manager
 *
 * Pluggable desktop widget system.
 * Third-party widgets: call WidgetManager.register({...}) before boot.
 *
 * Lifecycle: register → enable → render → (update*) → disable → destroy
 * Config: persisted to UCI via desktop-config.
 */

(function() {
    'use strict';

    var DESKTOP = window.LuCIDesktop;
    var WidgetManager = {
        registry: {},    // id → {id, name, defaults, render, update, destroy}
        instances: {},   // id → {id, el, x, y, opacity, clickThrough, data}
        _dragging: null,

        // ===== Registration =====

        // Register a widget type. Called once per widget type (usually at load time).
        // def: {id, name, defaults?, render(el, data), update?(el, data), destroy?(el, data)}
        register: function(def) {
            if (!def.id) throw new Error('Widget requires an id');
            if (!def.render) throw new Error('Widget requires a render function');
            if (this.registry[def.id]) throw new Error('Widget "' + def.id + '" already registered');

            this.registry[def.id] = {
                id: def.id,
                name: def.name || def.id,
                defaults: Object.assign({
                    x: 100, y: 100,
                    opacity: 0.7,
                    clickThrough: true,
                    scale: 1.0
                }, def.defaults || {}),
                render: def.render,
                update: def.update || null,
                destroy: def.destroy || null,
                data: def.data || null,
                modes: def.modes || null
            };
        },

        // ===== Lifecycle =====

        // Enable a widget: create its DOM element, call render, start updates.
        enable: function(id, overrides) {
            var def = this.registry[id];
            if (!def) throw new Error('Widget "' + id + '" not registered');
            if (this.instances[id]) throw new Error('Widget "' + id + '" already enabled');

            var cfg = Object.assign({}, def.defaults, overrides || {});

            // Negative x = from right edge, negative y = from bottom (above taskbar)
            var x = cfg.x, y = cfg.y;
            if (x < 0) x = window.innerWidth + x;
            if (y < 0) y = window.innerHeight - 44 + y; // 44 = taskbar height approx

            var el = document.createElement('div');
            el.className = 'widget-instance widget-' + id;
            el.setAttribute('data-widget-id', id);
            el.style.cssText =
                'position:absolute;' +
                'left:' + x + 'px;' +
                'top:' + y + 'px;' +
                'opacity:' + cfg.opacity + ';' +
                'pointer-events:' + (cfg.clickThrough ? 'none' : 'auto') + ';' +
                'transform:scale(' + cfg.scale + ');';

            // Store resolved positions
            cfg.x = x; cfg.y = y;

            var inst = {
                id: id,
                el: el,
                x: x, y: y,
                _pctX: (x / window.innerWidth * 100),
                _pctY: Math.max(0, y / (window.innerHeight - 44) * 100),
                opacity: cfg.opacity,
                clickThrough: cfg.clickThrough,
                scale: cfg.scale,
                data: Object.assign({}, def.data || {}, {mode: cfg.mode}, cfg.data || {}),
                _timer: null
            };

            // Append to layer
            var layer = this._getLayer();
            layer.appendChild(el);

            // Call render
            def.render.call(def, el, inst.data);

            // Start update timer if defined
            if (def.update) {
                inst._timer = setInterval(function() {
                    def.update.call(def, el, inst.data);
                }, (cfg.updateInterval || 5000));
            }

            // Make draggable (unless clickThrough blocks it — we toggle during drag)
            this._makeDraggable(el, id);

            this.instances[id] = inst;
            // Clamp to visible area after render
            var self = this;
            setTimeout(function() { self._clampOne(inst); }, 50);
            this.saveConfig();

            DESKTOP.emit('widget-enabled', {id: id});
        },

        // Disable a widget: remove DOM element, stop updates, call destroy.
        disable: function(id) {
            var inst = this.instances[id];
            if (!inst) return;

            var def = this.registry[id];

            if (inst._timer) {
                clearInterval(inst._timer);
                inst._timer = null;
            }

            if (def && def.destroy) {
                def.destroy.call(def, inst.el, inst.data);
            }

            if (inst.el && inst.el.parentNode) {
                inst.el.parentNode.removeChild(inst.el);
            }

            delete this.instances[id];
            this.saveConfig();

            DESKTOP.emit('widget-disabled', {id: id});
        },

        // ===== Per-widget controls =====

        setOpacity: function(id, value) {
            var inst = this.instances[id];
            if (!inst) return;
            inst.opacity = Math.max(0.1, Math.min(1.0, parseFloat(value) || 0.7));
            inst.el.style.opacity = inst.opacity;
            this.saveConfig();
        },

        setClickThrough: function(id, bool) {
            var inst = this.instances[id];
            if (!inst) return;
            inst.clickThrough = !!bool;
            inst.el.style.pointerEvents = inst.clickThrough ? 'none' : 'auto';
            this.saveConfig();
        },

        setMode: function(id, mode) {
            var inst = this.instances[id];
            var def = this.registry[id];
            if (!inst || !def) return;
            inst.data.mode = mode;
            // Re-render with new mode
            def.render.call(def, inst.el, inst.data);
            this.saveConfig();
        },

        setPosition: function(id, x, y) {
            var inst = this.instances[id];
            if (!inst) return;
            inst.x = Math.max(0, x); inst.y = Math.max(0, y);
            inst._pctX = inst.x / window.innerWidth * 100;
            inst._pctY = Math.max(0, inst.y / (window.innerHeight - 44) * 100);
            inst.el.style.left = inst.x + 'px';
            inst.el.style.top = inst.y + 'px';
            this.saveConfig();
        },

        // ===== Config persistence =====

        saveConfig: function() {
            this._saveToUCI();
        },

        loadConfig: function() {
            var data = null;

            var cfgEl = document.getElementById('desktop-config');
            if (cfgEl) {
                try {
                    var cfg = JSON.parse(cfgEl.textContent);
                    if (cfg.widgets) data = cfg.widgets;
                } catch(e) {}
            }

            if (!data) {
                try {
                } catch(e) {}
            }

            if (data && data.instances && data.instances.length) {
                var self = this;
                data.instances.forEach(function(cfg) {
                    if (self.registry[cfg.id]) {
                        try { self.enable(cfg.id, cfg); } catch(e) {}
                    }
                });
            }
        },

        _saveToUCI: function() {
            var data = {instances: []};
            var self = this;
            Object.keys(this.instances).forEach(function(id) {
                var i = self.instances[id];
                // Persist all widget-specific data fields (noteText, noteColor, etc.)
                var extra = {};
                for (var k in i.data) {
                    if (i.data.hasOwnProperty(k) && k !== 'mode') extra[k] = i.data[k];
                }
                data.instances.push({
                    id: id, x: i.x, y: i.y,
                    opacity: i.opacity, clickThrough: i.clickThrough,
                    scale: i.scale, mode: i.data.mode,
                    data: extra
                });
            });
            // Update in-page config immediately (like ThemeConfig does)
            var cfgEl = document.getElementById('desktop-config');
            if (cfgEl) {
                try {
                    var cfg = JSON.parse(cfgEl.textContent);
                    cfg.widgets = data;
                    cfgEl.textContent = JSON.stringify(cfg);
                } catch(e) {}
            }
            // POST to UCI via unified endpoint
            console.log('[widget] _saveToUCI: ' + data.instances.length + ' instances');
            if (data.instances.length > 0) {
                var d0 = data.instances[0].data;
                console.log('[widget] _saveToUCI first instance: ' + JSON.stringify(d0));
            }
            LuCIDesktop.saveDesktopSection('widgets', data);
        },

        // ===== Settings panel =====

        openSettings: function() {
            // Remove existing
            var existing = document.getElementById('widget-settings');
            if (existing) existing.remove();

            var panel = document.createElement('div');
            panel.id = 'widget-settings';
            panel.className = 'widget-settings';
            panel.innerHTML = this._buildSettingsHTML();
            panel.addEventListener('mousedown', function(e) { e.stopPropagation(); });
            // Make draggable + resizable (shared helper)
            PanelHelper.makeMovable(panel);
            PanelHelper.makeResizable(panel);
            document.body.appendChild(panel);
            PanelHelper.fadeIn(panel);

            this._bindSettingsEvents(panel);
        },

        closeSettings: function() {
            var panel = document.getElementById('widget-settings');
            if (panel) panel.remove();
        },

        _buildSettingsHTML: function() {
            var self = this;
            var html = '<div class="widget-settings-header">' +
                '<h3>Desktop Widgets</h3>' +
                '<button class="btn-close-settings">✕</button></div>' +
                '<div class="widget-settings-body">';

            // List registered widgets
            var regIds = Object.keys(this.registry);
            if (regIds.length === 0) {
                html += '<p class="widget-settings-empty">No widgets registered.</p>';
            }

            regIds.forEach(function(id) {
                var def = self.registry[id];
                var inst = self.instances[id];
                var enabled = !!inst;
                var opacity = inst ? inst.opacity : def.defaults.opacity;
                var ct = inst ? inst.clickThrough : def.defaults.clickThrough;

                html += '<div class="widget-settings-item" data-widget-id="' + id + '">' +
                    '<label class="widget-toggle">' +
                    '<input type="checkbox" class="widget-enable-cb"' + (enabled ? ' checked' : '') + '>' +
                    '<span>' + def.name + '</span></label>';

                if (enabled) {
                    html += '<div class="widget-controls">' +
                        '<label>Opacity <input type="range" class="widget-opacity" min="0.1" max="1" step="0.05" value="' + opacity + '"></label>' +
                        '<label><input type="checkbox" class="widget-ct"' + (ct ? ' checked' : '') + '> Click-through</label>';

                    // Mode selector (if widget defines modes)
                    if (def.modes) {
                        var currentMode = inst ? inst.data.mode : def.defaults.mode;
                        html += '<label>Mode <select class="widget-mode">';
                        Object.keys(def.modes).forEach(function(m) {
                            html += '<option value="' + m + '"' + (m === currentMode ? ' selected' : '') + '>' + def.modes[m] + '</option>';
                        });
                        html += '</select></label>';
                    }

                    html += '</div>';
                }

                html += '</div>';
            });

            html += '</div>';
            return html;
        },

        _bindSettingsEvents: function(panel) {
            var self = this;

            panel.querySelector('.btn-close-settings').addEventListener('click', function() {
                self.closeSettings();
            });

            // Enable/disable toggle
            panel.querySelectorAll('.widget-enable-cb').forEach(function(cb) {
                cb.addEventListener('change', function() {
                    var item = cb.closest('.widget-settings-item');
                    var id = item.getAttribute('data-widget-id');
                    if (cb.checked) {
                        // Re-show: either re-enable or just show hidden instance
                        if (self.instances[id]) {
                            self.instances[id].el.style.display = '';
                            self.instances[id].data._hidden = false;
                            self.saveConfig();
                        } else {
                            self.enable(id);
                        }
                    } else {
                        // Hide without deleting data
                        if (self.instances[id]) {
                            self.instances[id].el.style.display = 'none';
                            self.instances[id].data._hidden = true;
                            self.saveConfig();
                        }
                    }
                    // Refresh panel
                    self.closeSettings();
                    self.openSettings();
                });
            });

            // Opacity slider
            panel.querySelectorAll('.widget-opacity').forEach(function(slider) {
                slider.addEventListener('input', function() {
                    var item = slider.closest('.widget-settings-item');
                    var id = item.getAttribute('data-widget-id');
                    self.setOpacity(id, parseFloat(slider.value));
                });
            });

            // Click-through toggle
            panel.querySelectorAll('.widget-ct').forEach(function(cb) {
                cb.addEventListener('change', function() {
                    var item = cb.closest('.widget-settings-item');
                    var id = item.getAttribute('data-widget-id');
                    self.setClickThrough(id, cb.checked);
                });
            });

            // Mode selector
            panel.querySelectorAll('.widget-mode').forEach(function(sel) {
                sel.addEventListener('change', function() {
                    var item = sel.closest('.widget-settings-item');
                    var id = item.getAttribute('data-widget-id');
                    self.setMode(id, sel.value);
                });
            });

            // Close on Escape
            panel.addEventListener('keydown', function(e) {
                if (e.key === 'Escape') self.closeSettings();
            });
        },

        // ===== Dragging =====
        // Widgets are draggable via document-level listeners (see bottom of file).
        // This just makes the element identifiable.
        _makeDraggable: function(el, id) {
            el.style.cursor = 'grab';
            // Actual drag logic is handled by document-level listeners
        },

        _dragMove: function(e) {
            // Exposed for testing — document mousemove handler calls setPosition directly
        },

        // ===== Internal =====
        _getLayer: function() {
            var layer = document.getElementById('widget-layer');
            if (!layer) {
                layer = document.createElement('div');
                layer.id = 'widget-layer';
                var desktop = document.getElementById('desktop');
                if (desktop) {
                    desktop.appendChild(layer);
                } else {
                    document.body.appendChild(layer);
                }
            }
            return layer;
        },

        // Boot: load saved config, auto-enable defaults if nothing saved
        init: function() {
            window.addEventListener('resize', this._clampOnResize.bind(this));
        },

        _clampOne: function(inst) {
            if (!inst || !inst.el) return;
            var w = inst.el.offsetWidth || 160;
            var h = inst.el.offsetHeight || 200;
            var margin = 20; // keep widgets off edges
            var maxX = Math.max(margin, window.innerWidth - w - margin);
            var maxY = Math.max(margin, window.innerHeight - 44 - h - margin);
            var x = Math.max(0, Math.min(inst.x, maxX));
            var y = Math.max(0, Math.min(inst.y, maxY));
            if (x !== inst.x || y !== inst.y) {
                inst.x = x; inst.y = y;
                inst.el.style.left = x + 'px';
                inst.el.style.top = y + 'px';
            }
        },

        _clampOnResize: function() {
            var self = this;
            Object.keys(this.instances).forEach(function(id) {
                self._clampOne(self.instances[id]);
            });
        },

        _loadAll: function() {
            this.loadConfig();
        }
    };

    // Handle actual drag tracking (the document-level listeners from _makeDraggable)
    // We maintain a single drag state at the manager level.
    var dragState = null;
    document.addEventListener('mousedown', function(e) {
        var widgetEl = e.target.closest('.widget-instance');
        if (!widgetEl) return;
        var id = widgetEl.getAttribute('data-widget-id');
        var inst = WidgetManager.instances[id];
        if (!inst) return;
        dragState = {
            id: id,
            startX: e.clientX, startY: e.clientY,
            origX: inst.x, origY: inst.y
        };
        // Temporarily disable clickThrough for drag duration
        widgetEl.style.pointerEvents = 'auto';
    });

    document.addEventListener('mousemove', function(e) {
        if (!dragState) return;
        var dx = e.clientX - dragState.startX;
        var dy = e.clientY - dragState.startY;
        WidgetManager.setPosition(dragState.id, dragState.origX + dx, dragState.origY + dy);
    });

    document.addEventListener('mouseup', function() {
        if (!dragState) return;
        var inst = WidgetManager.instances[dragState.id];
        if (inst && inst.clickThrough) {
            inst.el.style.pointerEvents = 'none';
        }
        dragState = null;
        WidgetManager.saveConfig();
    });

    DESKTOP.register('widget', WidgetManager);
    window.WidgetManager = WidgetManager;
})();
