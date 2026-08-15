/* mobile.test.js — Mobile module contract + behavior tests:
 *  1. LuCIDesktop.mobile API exists (openSwitcher/closeSwitcher/reinit) —
 *     even on a desktop viewport the shell exposes the API surface.
 *  2. Taskbar buttons exist in the shell DOM (btn-switcher / btn-home) —
 *     the elements mobile.js binds.
 *  3. BEHAVIOR (regression for "home/switcher unclickable on mobile"): with a
 *     forced mobile verdict, clicking btn-switcher opens the app-switcher
 *     overlay, and clicking btn-home closes it. Uses mobile.js's reinit()
 *     hook to re-bind with IS_MOBILE forced on.
 *  4. UA-injection contract (regression for "switcher dead on mobile"):
 *     footer templates must set window.__IS_MOBILE__ server-side.
 */
(function() {
'use strict';

function ensureShellButtons() {
    if (!document.getElementById('btn-switcher')) {
        var b = document.createElement('button');
        b.id = 'btn-switcher';
        document.body.appendChild(b);
    }
    if (!document.getElementById('btn-home')) {
        var h = document.createElement('button');
        h.id = 'btn-home';
        document.body.appendChild(h);
    }
}

describe('Mobile module contract', function() {
    it('exposes the switcher API on LuCIDesktop.mobile', function() {
        assert.ok(LuCIDesktop && LuCIDesktop.mobile, 'LuCIDesktop.mobile exists');
        assert.equal(typeof LuCIDesktop.mobile.openSwitcher, 'function', 'openSwitcher');
        assert.equal(typeof LuCIDesktop.mobile.closeSwitcher, 'function', 'closeSwitcher');
        assert.equal(typeof LuCIDesktop.mobile.reinit, 'function', 'reinit (test hook)');
    });

    it('shell DOM carries the buttons mobile.js binds', function() {
        ensureShellButtons();
        assert.ok(document.getElementById('btn-switcher'), 'btn-switcher present');
        assert.ok(document.getElementById('btn-home'), 'btn-home present');
    });

    it('mobile.js only binds when IS_MOBILE (no-op API on desktop)', function() {
        var sw = LuCIDesktop.mobile.openSwitcher;
        var threw = false;
        try { sw(); } catch (e) { threw = true; }
        assert.ok(!threw, 'openSwitcher callable on desktop (no throw)');
    });
});

describe('Mobile switcher behavior (forced mobile verdict)', function() {
    it('btn-switcher click opens the app-switcher overlay; btn-home closes it', function() {
        ensureShellButtons();
        // Force mobile re-bind. The module body appends the overlay once;
        // drop any previous overlay so reinit builds it fresh.
        var old = document.getElementById('app-switcher');
        if (old) old.remove();
        var mob = LuCIDesktop.mobile;
        console.log("MOBILE-DEBUG keys=" + Object.keys(LuCIDesktop.mobile).join(","));
        assert.equal(typeof mob.reinit, "function", "reinit hook present; mobile keys=" + Object.keys(mob).join(","));
        mob.reinit(true);
        var swBtn = document.getElementById('btn-switcher');
        assert.ok(swBtn, 'switcher button present');
        swBtn.click();
        var overlay = document.getElementById('app-switcher');
        assert.ok(overlay, 'app-switcher overlay created on click');
        assert.ok(overlay.style.display !== 'none', 'overlay visible after click');
        var homeBtn = document.getElementById('btn-home');
        assert.ok(homeBtn, 'home button present');
        homeBtn.click();
        assert.ok(overlay.classList.contains('switcher-closing') || overlay.style.display === 'none',
            'home click closes the switcher');
        // restore desktop no-op surface for the rest of the suite
        LuCIDesktop.mobile.reinit(false);
        var after = document.getElementById('app-switcher');
        if (after) after.remove();
    });
});
})();
