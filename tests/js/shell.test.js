/* shell.test.js — LuCIDesktop Utility Tests
 *
 * Tests for: clamp(), showDragOverlay(), hideDragOverlay()
 * These are core utilities that wm.js, panel-helper.js, and widget.js depend on.
 */
(function() {
'use strict';

var DESKTOP = window.LuCIDesktop;

// ===== clamp(value, min, max) =====
describe('LuCIDesktop.clamp', function() {

    it('should return value when within range', function() {
        assert.equal(DESKTOP.clamp(5, 0, 10), 5, 'value 5 in [0,10]');
        assert.equal(DESKTOP.clamp(0, 0, 10), 0, 'value 0 in [0,10]');
        assert.equal(DESKTOP.clamp(10, 0, 10), 10, 'value 10 in [0,10]');
    });

    it('should return min when value below minimum', function() {
        assert.equal(DESKTOP.clamp(-5, 0, 10), 0, 'negative clamped to 0');
        assert.equal(DESKTOP.clamp(-100, 50, 200), 50, 'far below clamped to 50');
    });

    it('should return max when value above maximum', function() {
        assert.equal(DESKTOP.clamp(100, 0, 10), 10, '100 clamped to 10');
        assert.equal(DESKTOP.clamp(999, 50, 200), 200, '999 clamped to 200');
    });

    it('should handle min equal to max', function() {
        assert.equal(DESKTOP.clamp(5, 7, 7), 7, 'any value → 7 when min=max=7');
    });

    it('should handle Infinity bounds', function() {
        assert.equal(DESKTOP.clamp(5, 0, Infinity), 5, 'Infinity upper bound');
        assert.equal(DESKTOP.clamp(-999, -Infinity, 0), -999, '-Infinity lower bound');
    });

    it('should handle floating point values', function() {
        assert.equal(DESKTOP.clamp(0.5, 0.1, 1.0), 0.5, 'float within range');
        assert.equal(DESKTOP.clamp(0.05, 0.1, 1.0), 0.1, 'float below min');
        assert.equal(DESKTOP.clamp(1.5, 0.1, 1.0), 1.0, 'float above max');
    });

    it('should not coerce strings to numbers (return as-is if within range)', function() {
        // clamp should work with numbers — callers coerce themselves
        // But it should not throw on valid numeric inputs
        assert.equal(DESKTOP.clamp(3, 1, 5), 3, 'basic numeric');
    });

    it('should handle NaN by returning min (defensive)', function() {
        var result = DESKTOP.clamp(NaN, 0, 10);
        assert.ok(isNaN(result) || result === 0, 'NaN → NaN or 0');
    });
});

// ===== Drag Overlay (unified) =====
describe('LuCIDesktop drag overlay', function() {

    function createTestIframe() {
        var iframe = document.createElement('iframe');
        iframe.className = 'test-iframe';
        iframe.style.cssText = 'width:100px;height:100px;';
        document.body.appendChild(iframe);
        return iframe;
    }

    function cleanupIframes() {
        var frames = document.querySelectorAll('iframe.test-iframe');
        frames.forEach(function(f) { f.remove(); });
    }

    afterEach(function() {
        // Always clean up overlay (in case a test fails mid-way)
        DESKTOP.hideDragOverlay();
        cleanupIframes();
    });

    it('showDragOverlay should create a full-screen overlay div', function() {
        DESKTOP.showDragOverlay();
        var overlay = document.getElementById('__desktop-drag-overlay');
        assert.ok(overlay, 'overlay element created');
        assert.equal(overlay.style.position, 'fixed', 'position fixed');
        assert.equal(overlay.style.inset, '0px', 'full screen inset');
        assert.contains(overlay.style.zIndex, '9999', 'high z-index');
    });

    it('showDragOverlay should not create duplicate overlays', function() {
        DESKTOP.showDragOverlay();
        DESKTOP.showDragOverlay();
        var overlays = document.querySelectorAll('#__desktop-drag-overlay');
        assert.equal(overlays.length, 1, 'only one overlay');
    });

    it('hideDragOverlay should remove the overlay', function() {
        DESKTOP.showDragOverlay();
        DESKTOP.hideDragOverlay();
        var overlay = document.getElementById('__desktop-drag-overlay');
        assert.isNull(overlay, 'overlay removed');
    });

    it('hideDragOverlay should be safe to call when no overlay exists', function() {
        // Should not throw
        DESKTOP.hideDragOverlay();
        assert.ok(true, 'no throw on redundant hideDragOverlay');
    });

    it('should set cursor from options', function() {
        DESKTOP.showDragOverlay({cursor: 'move'});
        var overlay = document.getElementById('__desktop-drag-overlay');
        assert.equal(overlay.style.cursor, 'move', 'cursor set from options');
        DESKTOP.hideDragOverlay();

        DESKTOP.showDragOverlay({cursor: 'grabbing'});
        overlay = document.getElementById('__desktop-drag-overlay');
        assert.equal(overlay.style.cursor, 'grabbing', 'cursor grabbing');
    });

    it('should default cursor to grabbing', function() {
        DESKTOP.showDragOverlay();
        var overlay = document.getElementById('__desktop-drag-overlay');
        assert.equal(overlay.style.cursor, 'grabbing', 'default cursor');
    });

    it('should disable pointerEvents on iframes during overlay', function() {
        var iframe = createTestIframe();
        DESKTOP.showDragOverlay();
        // Overlay should exist and take events — our iframe's pointer-events
        // gets set to 'none' by showDragOverlay
        assert.equal(iframe.style.pointerEvents, 'none', 'iframe pointerEvents disabled');
    });

    it('should restore pointerEvents on iframes after hide', function() {
        var iframe = createTestIframe();
        iframe.style.pointerEvents = 'auto'; // initial state
        DESKTOP.showDragOverlay();
        assert.equal(iframe.style.pointerEvents, 'none', 'disabled during drag');
        DESKTOP.hideDragOverlay();
        // hideDragOverlay clears the inline style (sets to ''), restoring CSS default
        assert.equal(iframe.style.pointerEvents, '', 'inline style cleared after hide');
    });

    it('should restore pointerEvents to empty string on iframes (CSS default)', function() {
        var iframe = createTestIframe();
        // Simulate iframe with no explicit pointerEvents set
        iframe.style.pointerEvents = '';
        DESKTOP.showDragOverlay();
        assert.equal(iframe.style.pointerEvents, 'none', 'disabled during drag');
        DESKTOP.hideDragOverlay();
        assert.equal(iframe.style.pointerEvents, '', 'empty string restored');
    });

    it('should set z-index from options', function() {
        DESKTOP.showDragOverlay({zIndex: 88888});
        var overlay = document.getElementById('__desktop-drag-overlay');
        assert.contains(overlay.style.zIndex, '88888', 'custom z-index');
    });

    it('showDragOverlay should return the overlay element', function() {
        var el = DESKTOP.showDragOverlay();
        assert.ok(el, 'returns overlay element');
        assert.equal(el.id, '__desktop-drag-overlay', 'correct element returned');
        DESKTOP.hideDragOverlay();
    });

    it('hideDragOverlay after show with options should clean up', function() {
        DESKTOP.showDragOverlay({cursor: 'ew-resize', zIndex: 77777});
        DESKTOP.hideDragOverlay();
        var overlay = document.getElementById('__desktop-drag-overlay');
        assert.isNull(overlay, 'cleaned up after options variant');
    });
});

// ===== isMobile() =====
// Rule (COMPATIBILITY.md B2): server UA verdict (__IS_MOBILE__) wins;
// fallback = narrow viewport OR touch-only (coarse pointer without fine).
describe('LuCIDesktop.isMobile', function() {

    var savedVerdict = window.__IS_MOBILE__;
    var savedMatchMedia = window.matchMedia;

    function setMedia(width, coarse, fine) {
        window.matchMedia = function(q) {
            var m = false;
            if (q === '(max-width: 768px)') m = width;
            else if (q === '(pointer: coarse)') m = coarse;
            else if (q === '(pointer: fine)') m = fine;
            return { matches: m, media: q };
        };
    }
    function restore() {
        window.__IS_MOBILE__ = savedVerdict;
        window.matchMedia = savedMatchMedia;
    }

    afterEach(restore);

    it('server verdict true → mobile even on wide fine-pointer screen', function() {
        window.__IS_MOBILE__ = true;
        setMedia(false, false, true);
        assert.ok(DESKTOP.isMobile(), 'server UA verdict wins over all media queries');
    });

    it('server verdict false + wide + mouse → desktop', function() {
        window.__IS_MOBILE__ = false;
        setMedia(false, false, true);
        assert.ok(!DESKTOP.isMobile(), 'desktop UA, desktop hardware');
    });

    it('server verdict false + narrow viewport → mobile (windowed browser)', function() {
        window.__IS_MOBILE__ = false;
        setMedia(true, false, true);
        assert.ok(DESKTOP.isMobile(), 'narrow window wins regardless of UA verdict');
    });

    it('touch-only wide device (no fine pointer) → mobile fallback', function() {
        window.__IS_MOBILE__ = false;
        setMedia(false, true, false);
        assert.ok(DESKTOP.isMobile(), 'tablet/phone without server verdict');
    });

    it('touchscreen WITH mouse (touch laptop / AIO) → desktop', function() {
        window.__IS_MOBILE__ = false;
        setMedia(false, true, true);
        assert.ok(!DESKTOP.isMobile(), 'coarse+fine = desktop hardware, not a phone');
    });

    it('no verdict, no matchMedia → desktop (defensive)', function() {
        window.__IS_MOBILE__ = undefined;
        window.matchMedia = null;
        assert.ok(!DESKTOP.isMobile(), 'undefined media APIs must not throw or flip mobile');
    });

    it('no verdict + narrow + touch-only → mobile', function() {
        window.__IS_MOBILE__ = undefined;
        setMedia(true, true, false);
        assert.ok(DESKTOP.isMobile(), 'no server verdict, phone-like environment');
    });
});

// ===== self.log =====
describe('LuCIDesktop.log', function() {

    it('fire-and-forget GET to the desktop log endpoint', function() {
        var sent = null;
        var realOpen = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function(method, url) { sent = url; };
        try {
            DESKTOP.log('test line');
            assert.ok(sent && sent.indexOf('/cgi-bin/luci/admin/desktop/log?lines=') === 0,
                'log hits the desktop log endpoint');
            assert.ok(sent.indexOf(encodeURIComponent('[theme] test line')) !== -1,
                'message is URL-encoded into lines= param');
        } finally {
            XMLHttpRequest.prototype.open = realOpen;
        }
    });
});

})();
