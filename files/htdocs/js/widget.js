/* Desktop Theme - Widget Manager
 *
 * Pluggable desktop widget system.
 * Third-party widgets: call WidgetManager.register({...}) before boot.
 *
 * Lifecycle: register → enable → render → (update*) → disable → destroy
 * Config: persisted to UCI via desktop-config.
 * Disable preserves config in _preservedConfigs so data survives toggle-off/X.
 */
(function() {
    'use strict';

    var DESKTOP = window.LuCIDesktop;
    var WidgetManager = {
        registry: {},         // id → {id, name, defaults, render, update, destroy}
        instances: {},        // id → {id, el, x, y, opacity, clickThrough, data}
        _preservedConfigs: {},// id → saved config for disabled-but-data-preserved widgets
        _dragging: null,

        // ===== Registration =====
        register: function(def) {
            if (!def.id) throw new Error('Widget requires an id');
            if (!def.render) throw new Error('Widget requires a render function');
            if (this.registry[def.id]) throw new Error('Widget "' + def.id + '" already registered');
            this.registry[def.id] = {
                id: def.id,
                name: def.name || def.id,
                defaults: Object.assign({ x: 100, y: 100, opacity: 0.7, clickThrough: true, scale: 1.0 }, def.defaults || {}),
                render: def.render,
                update: def.update || null,
                destroy: def.destroy || null,
                data: def.data || null,
                modes: def.modes || null
            };
        },

        // ===== Lifecycle =====
        enable: function(id, overrides) {
            var def = this.registry[id];
            if (!def) throw new Error('Widget "' + id + '" not registered');
            if (this.instances[id]) throw new Error('Widget "' + id + '" already enabled');

            // Restore from preserved config if available
            if (!overrides && this._preservedConfigs[id]) {
                overrides = this._preservedConfigs[id];
                delete this._preservedConfigs[id];
                console.log('[widget] enable ' + id + ' — restored preserved config');
            }

            var cfg = Object.assign({}, def.defaults, overrides || {});
            var x = cfg.x, y = cfg.y;
            if (x < 0) x = window.innerWidth + x;
            if (y < 0) y = window.innerHeight - 44 + y;

            var el = document.createElement('div');
            el.className = 'widget-instance widget-' + id;
            el.setAttribute('data-widget-id', id);
            el.style.cssText =
                'position:absolute;left:' + x + 'px;top:' + y + 'px;' +
                'opacity:' + cfg.opacity + ';' +
                'pointer-events:' + (cfg.clickThrough ? 'none' : 'auto') + ';' +
                'transform:scale(' + cfg.scale + ');';
            cfg.x = x; cfg.y = y;

            var inst = {
                id: id, el: el,
                x: x, y: y,
                _pctX: (x / window.innerWidth * 100),
                _pctY: Math.max(0, y / (window.innerHeight - 44) * 100),
                opacity: cfg.opacity,
                clickThrough: cfg.clickThrough,
                scale: cfg.scale,
                data: Object.assign({}, def.data || {}, {mode: cfg.mode}, cfg.data || {}),
                _timer: null
            };

            var layer = this._getLayer();
            layer.appendChild(el);
            def.render.call(def, el, inst.data);

            if (def.update) {
                inst._timer = setInterval(function() {
                    def.update.call(def, el, inst.data);
                }, (cfg.updateInterval || 5000));
            }

            this._makeDraggable(el, id);
            this.instances[id] = inst;
            var self = this;
            setTimeout(function() { self._clampOne(inst); }, 50);
            this.saveConfig();
            DESKTOP.emit('widget-enabled', {id: id});
        },

        // Disable: removes DOM, stops timer, calls destroy.
        // Config is preserved in _preservedConfigs so re-enable restores data.
        disable: function(id) {
            var inst = this.instances[id];
            if (!inst) return;
            var def = this.registry[id];

            if (inst._timer) { clearInterval(inst._timer); inst._timer = null; }
            if (def && def.destroy) { def.destroy.call(def, inst.el, inst.data); }
            if (inst.el && inst.el.parentNode) { inst.el.parentNode.removeChild(inst.el); }

            // Preserve full config before deleting instance
            this._preservedConfigs[id] = this._buildConfig(inst);
            console.log('[widget] disable ' + id + ' — config preserved, data keys=' +
                        Object.keys(inst.data).filter(function(k){return k!=='mode'}).join(','));

            delete this.instances[id];
            this.saveConfig();
            DESKTOP.emit('widget-disabled', {id: id});
        },

        // Build a storable config from an instance (used by disable + _saveToUCI)
        _buildConfig: function(inst) {
            var extra = {};
            for (var k in inst.data) {
                if (inst.data.hasOwnProperty(k) && k !== 'mode') extra[k] = inst.data[k];
            }
            return {
                id: inst.id, x: inst.x, y: inst.y,
                opacity: inst.opacity, clickThrough: inst.clickThrough,
                scale: inst.scale, mode: inst.data.mode,
                data: extra
            };
        },

        // Permanently remove preserved config (for "Clear data" button)
        clearPreserved: function(id) {
            delete this._preservedConfigs[id];
            this.saveConfig();
            console.log('[widget] clearPreserved ' + id);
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
        saveConfig: function() { this._saveToUCI(); },

        loadConfig: function() {
            var data = null;
            var cfgEl = document.getElementById('desktop-config');
            if (cfgEl) {
                try { var cfg = JSON.parse(cfgEl.textContent); if (cfg.widgets) data = cfg.widgets; } catch(e) {}
            }
            if (!data) return;
            if (data.instances && data.instances.length) {
                var self = this;
                data.instances.forEach(function(cfg) {
                    if (!self.registry[cfg.id]) return;
                    // If widget is already enabled, it's a preserved config
                    if (self.instances[cfg.id]) return;
                    try { self.enable(cfg.id, cfg); } catch(e) {}
                });
            }
            // Any instances in UCI that aren't active → store as preserved
            if (data.instances) {
                var self = this;
                data.instances.forEach(function(cfg) {
                    if (!self.instances[cfg.id] && self.registry[cfg.id]) {
                        self._preservedConfigs[cfg.id] = cfg;
                        console.log('[widget] loadConfig: preserved ' + cfg.id);
                    }
                });
            }
        },

        _saveToUCI: function() {
            var data = {instances: []};
            var self = this;

            // Active instances
            Object.keys(this.instances).forEach(function(id) {
                data.instances.push(self._buildConfig(self.instances[id]));
            });

            // Preserved (disabled) configs — data survives toggle-off/X
            Object.keys(this._preservedConfigs).forEach(function(id) {
                // Avoid duplicates if somehow both active and preserved
                if (!self.instances[id]) {
                    data.instances.push(self._preservedConfigs[id]);
                }
            });

            // Update in-page config
            var cfgEl = document.getElementById('desktop-config');
            if (cfgEl) {
                try {
                    var cfg = JSON.parse(cfgEl.textContent);
                    cfg.widgets = data;
                    cfgEl.textContent = JSON.stringify(cfg);
                } catch(e) {}
            }

            console.log('[widget] _saveToUCI: ' + data.instances.length + ' instances (active=' +
                        Object.keys(this.instances).length + ' preserved=' + Object.keys(this._preservedConfigs).length + ')');

            LuCIDesktop.saveDesktopSection('widgets', data);
        },

        // ===== Settings panel =====
        openSettings: function() {
            var existing = document.getElementById('widget-settings');
            if (existing) existing.remove();

            var panel = document.createElement('div');
            panel.id = 'widget-settings';
            panel.className = 'widget-settings';
            panel.innerHTML = this._buildSettingsHTML();
            panel.addEventListener('mousedown', function(e) { e.stopPropagation(); });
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
            var html = '<div class="widget-settings-header"><h3>Desktop Widgets</h3>' +
                '<button class="btn-close-settings">✕</button></div>' +
                '<div class="widget-settings-body">';

            var regIds = Object.keys(this.registry);
            if (regIds.length === 0) {
                html += '<p class="widget-settings-empty">No widgets registered.</p>';
            }

            regIds.forEach(function(id) {
                var def = self.registry[id];
                var inst = self.instances[id];
                var hasPreserved = !!self._preservedConfigs[id];
                var enabled = !!inst;

                html += '<div class="widget-settings-item" data-widget-id="' + id + '">' +
                    '<label class="widget-toggle">' +
                    '<input type="checkbox" class="widget-enable-cb"' + (enabled ? ' checked' : '') + '>' +
                    '<span>' + def.name + '</span></label>';

                if (enabled) {
                    var opacity = inst.opacity;
                    var ct = inst.clickThrough;
                    html += '<div class="widget-controls">' +
                        '<label>Opacity <input type="range" class="widget-opacity" min="0.1" max="1" step="0.05" value="' + opacity + '"></label>' +
                        '<label><input type="checkbox" class="widget-ct"' + (ct ? ' checked' : '') + '> Click-through</label>';
                    if (def.modes) {
                        html += '<label>Mode <select class="widget-mode">';
                        Object.keys(def.modes).forEach(function(m) {
                            html += '<option value="' + m + '"' + (m === inst.data.mode ? ' selected' : '') + '>' + def.modes[m] + '</option>';
                        });
                        html += '</select></label>';
                    }
                    html += '</div>';
                }

                // "Clear data" button for widgets that have preserved data
                if (hasPreserved) {
                    html += '<div style="margin-top:4px;margin-left:26px;">' +
                        '<button class="wps-clear-data" data-id="' + id + '" ' +
                        'style="font-size:10px;padding:2px 8px;background:#e74c3c;color:#fff;' +
                        'border:none;border-radius:3px;cursor:pointer;" ' +
                        'title="Permanently delete all saved content">Clear data</button></div>';
                }

                html += '</div>';
            });

            html += '</div>';
            return html;
        },

        _bindSettingsEvents: function(panel) {
            var self = this;
            panel.querySelector('.btn-close-settings').addEventListener('click', function() { self.closeSettings(); });

            // Enable/disable toggle
            panel.querySelectorAll('.widget-enable-cb').forEach(function(cb) {
                cb.addEventListener('change', function() {
                    var item = cb.closest('.widget-settings-item');
                    var id = item.getAttribute('data-widget-id');
                    if (cb.checked) {
                        self.enable(id);  // restores from _preservedConfigs if available
                    } else {
                        self.disable(id); // preserves config in _preservedConfigs
                    }
                    self.closeSettings();
                    self.openSettings();
                });
            });

            // Clear data button
            panel.querySelectorAll('.wps-clear-data').forEach(function(btn) {
                btn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    var id = btn.getAttribute('data-id');
                    if (confirm('Permanently delete all saved data for ' + id + '?')) {
                        self.clearPreserved(id);
                        self.closeSettings();
                        self.openSettings();
                    }
                });
            });

            panel.querySelectorAll('.widget-opacity').forEach(function(slider) {
                slider.addEventListener('input', function() {
                    var id = slider.closest('.widget-settings-item').getAttribute('data-widget-id');
                    self.setOpacity(id, parseFloat(slider.value));
                });
            });
            panel.querySelectorAll('.widget-ct').forEach(function(cb) {
                cb.addEventListener('change', function() {
                    var id = cb.closest('.widget-settings-item').getAttribute('data-widget-id');
                    self.setClickThrough(id, cb.checked);
                });
            });
            panel.querySelectorAll('.widget-mode').forEach(function(sel) {
                sel.addEventListener('change', function() {
                    var id = sel.closest('.widget-settings-item').getAttribute('data-widget-id');
                    self.setMode(id, sel.value);
                });
            });
            panel.addEventListener('keydown', function(e) { if (e.key === 'Escape') self.closeSettings(); });
        },

        // ===== Dragging =====
        _makeDraggable: function(el, id) { el.style.cursor = 'grab'; },
        _dragMove: function(e) {},

        _getLayer: function() {
            var layer = document.getElementById('widget-layer');
            if (!layer) {
                layer = document.createElement('div');
                layer.id = 'widget-layer';
                var desktop = document.getElementById('desktop');
                if (desktop) { desktop.appendChild(layer); } else { document.body.appendChild(layer); }
            }
            return layer;
        },

        init: function() { window.addEventListener('resize', this._clampOnResize.bind(this)); },

        _clampOne: function(inst) {
            if (!inst || !inst.el) return;
            var w = inst.el.offsetWidth || 160, h = inst.el.offsetHeight || 200;
            var margin = 20;
            var maxX = Math.max(margin, window.innerWidth - w - margin);
            var maxY = Math.max(margin, window.innerHeight - 44 - h - margin);
            var x = Math.max(0, Math.min(inst.x, maxX));
            var y = Math.max(0, Math.min(inst.y, maxY));
            if (x !== inst.x || y !== inst.y) { inst.x = x; inst.y = y;
                inst.el.style.left = x + 'px'; inst.el.style.top = y + 'px'; }
        },

        _clampOnResize: function() {
            var self = this;
            Object.keys(this.instances).forEach(function(id) { self._clampOne(self.instances[id]); });
        },

        _loadAll: function() { this.loadConfig(); }
    };

    var dragState = null;
    document.addEventListener('mousedown', function(e) {
        var widgetEl = e.target.closest('.widget-instance');
        if (!widgetEl) return;
        var id = widgetEl.getAttribute('data-widget-id');
        var inst = WidgetManager.instances[id];
        if (!inst) return;
        dragState = { id: id, startX: e.clientX, startY: e.clientY, origX: inst.x, origY: inst.y };
        widgetEl.style.pointerEvents = 'auto';
    });
    document.addEventListener('mousemove', function(e) {
        if (!dragState) return;
        var dx = e.clientX - dragState.startX, dy = e.clientY - dragState.startY;
        WidgetManager.setPosition(dragState.id, dragState.origX + dx, dragState.origY + dy);
    });
    document.addEventListener('mouseup', function() {
        if (!dragState) return;
        var inst = WidgetManager.instances[dragState.id];
        if (inst && inst.clickThrough) inst.el.style.pointerEvents = 'none';
        dragState = null;
        WidgetManager.saveConfig();
    });

    DESKTOP.register('widget', WidgetManager);
    window.WidgetManager = WidgetManager;
})();
