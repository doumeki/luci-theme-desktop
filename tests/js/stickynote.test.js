/* stickynote.test.js — Sticky Note core behaviors (7-color page model):
 *  1. render shows notes[activeColor] (content follows the SHOW color)
 *  2. color switch = switch page: each color's content is independent
 *  3. input saves to the CURRENT page's color key
 *  4. legacy {content} entries migrate into the color-keyed pages
 *  5. close marks closed (content kept), re-enable restores + clears
 */
(function() {
'use strict';

var COLORS = ['#f9e74a', '#f78b6e', '#7ec8a0', '#6eb5f7', '#c49bdb', '#f5a3c7', '#ffffff'];

function stickyConfig(entries) {
    var cfgEl = document.getElementById('desktop-config');
    var cfg = JSON.parse(cfgEl.textContent || '{}');
    cfg.stickysync = entries;
    cfgEl.textContent = JSON.stringify(cfg);
}

function noteBody(inst) { return inst.el.querySelector('.sticky-body'); }
function noteSel(inst) { return inst.el.querySelector('.sticky-color'); }
function afterSync(slot) {
    return JSON.parse(document.getElementById('desktop-config').textContent).stickysync[slot];
}

describe('Sticky note: 7-color page model', function() {
    afterEach(function() {
        WidgetManager._instancesOf('sticky-note').forEach(function(iid) { WidgetManager.disable(iid); });
    });

    it('renders notes[activeColor] — content follows the SHOW color', function() {
        stickyConfig({ 'sn-P1': { notes: { '#f9e74a': 'yellow page', '#7ec8a0': 'green page' }, activeColor: '#7ec8a0' } });
        WidgetManager.enable('sticky-note', { id: 'sn-P1' });
        var inst = WidgetManager.instances['sn-P1'];
        assert.contains(noteBody(inst).textContent || '', 'green page', 'green page shown (activeColor)');
        assert.equal(noteSel(inst).value, '#7ec8a0', 'picker shows the show color');
    });

    it('color switch changes WHICH page shows; each page keeps its own content', function() {
        stickyConfig({ 'sn-P2': { notes: { '#f9e74a': 'Y', '#7ec8a0': 'G' }, activeColor: '#7ec8a0' } });
        WidgetManager.enable('sticky-note', { id: 'sn-P2' });
        var inst = WidgetManager.instances['sn-P2'];
        assert.contains(noteBody(inst).textContent || '', 'G', 'green first');
        var sel = noteSel(inst);
        sel.value = '#f9e74a';
        sel.dispatchEvent(new Event('change'));
        assert.contains(noteBody(inst).textContent || '', 'Y', 'yellow after switch');
        sel.value = '#7ec8a0';
        sel.dispatchEvent(new Event('change'));
        assert.contains(noteBody(inst).textContent || '', 'G', 'green back, content intact');
    });

    it('input saves to the CURRENT page color key only', function() {
        stickyConfig({ 'sn-P3': { notes: { '#f9e74a': '', '#7ec8a0': 'G0' }, activeColor: '#7ec8a0' } });
        WidgetManager.enable('sticky-note', { id: 'sn-P3' });
        var inst = WidgetManager.instances['sn-P3'];
        noteBody(inst).textContent = 'G1';
        noteBody(inst).dispatchEvent(new Event('input'));
        var e = afterSync('sn-P3');
        assert.equal(e.notes['#7ec8a0'], 'G1', 'green page updated');
        assert.equal(e.notes['#f9e74a'], '', 'yellow page untouched');
    });

    it('legacy {content} entry migrates into the activeColor page', function() {
        stickyConfig({ 'sn-P4': { content: 'legacy text', activeColor: '#7ec8a0' } });
        WidgetManager.enable('sticky-note', { id: 'sn-P4' });
        var inst = WidgetManager.instances['sn-P4'];
        assert.contains(noteBody(inst).textContent || '', 'legacy text', 'content rendered');
        var e = afterSync('sn-P4');
        assert.equal(e.notes['#7ec8a0'], 'legacy text', 'content landed on the show-color page');
        assert.equal(e.content, undefined, 'legacy content field removed');
        assert.ok(e.notes, 'notes map exists');
        COLORS.forEach(function(c) { if (e.notes[c] === undefined) assert.fail('missing color key ' + c); });
    });

    it('close marks closed and keeps content; re-enable clears the marker', function() {
        stickyConfig({ 'sn-P5': { notes: { '#f9e74a': 'keep me' }, activeColor: '#f9e74a' } });
        WidgetManager.enable('sticky-note', { id: 'sn-P5' });
        var inst = WidgetManager.instances['sn-P5'];
        inst.el.querySelector('.sticky-del').click();
        var closed = afterSync('sn-P5');
        assert.equal(closed.closed, true, 'marked closed');
        assert.equal(closed.notes['#f9e74a'], 'keep me', 'content preserved');
        WidgetManager.enable('sticky-note', { id: 'sn-P5' });
        var re = afterSync('sn-P5');
        assert.ok(!re.closed, 'closed marker cleared on re-enable');
        assert.contains(noteBody(WidgetManager.instances['sn-P5']).textContent || '', 'keep me', 'content restored');
    });
});
})();
