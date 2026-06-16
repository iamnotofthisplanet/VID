/* Headless smoke test: boots LUMEN in jsdom and exercises interactions.
   Not a substitute for real browser testing, but catches reference/binding bugs. */
const fs = require('fs');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync('index.html', 'utf8').replace('<script src="app.js"></script>', '');
const appjs = fs.readFileSync('app.js', 'utf8');

const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://localhost/' });
const { window } = dom;
const { document } = window;

/* ---- stub the bits jsdom doesn't implement ---- */
const proto = window.HTMLMediaElement.prototype;
Object.defineProperty(proto, 'play', { value: () => Promise.resolve() });
Object.defineProperty(proto, 'pause', { value: function () { this.dispatchEvent(new window.Event('pause')); } });
Object.defineProperty(proto, 'load', { value: () => {} });
Object.defineProperty(proto, 'buffered', { get: () => ({ length: 0, start: () => 0, end: () => 0 }) });
Object.defineProperty(proto, 'duration', { configurable: true, get() { return this._dur ?? NaN; }, set(v) { this._dur = v; } });
Object.defineProperty(proto, 'videoWidth', { get: () => 1280 });
Object.defineProperty(proto, 'videoHeight', { get: () => 720 });
proto.requestPictureInPicture = () => Promise.resolve({});
window.HTMLElement.prototype.requestFullscreen = () => Promise.resolve();
window.HTMLElement.prototype.setPointerCapture = () => {};
window.HTMLElement.prototype.releasePointerCapture = () => {};
document.exitFullscreen = () => Promise.resolve();
window.HTMLCanvasElement.prototype.getContext = () => ({ drawImage() {}, fillRect() {} });
window.HTMLCanvasElement.prototype.toBlob = (cb) => cb(new window.Blob());
window.HTMLCanvasElement.prototype.toDataURL = () => 'data:,';
window.URL.createObjectURL = () => 'blob:fake';
window.URL.revokeObjectURL = () => {};
window.AudioContext = class { createMediaElementSource() { return { connect() {} }; } createAnalyser() { return { connect() {}, fftSize: 0, frequencyBinCount: 8, getByteFrequencyData() {} }; } resume() {} };

let errors = [];
window.addEventListener('error', e => errors.push('window.error: ' + e.message));
const origConsoleErr = console.error;

/* ---- boot ---- */
window.eval(appjs);
document.dispatchEvent(new window.Event('DOMContentLoaded', { bubbles: true }));

const L = window.lumen;
let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; /* console.log('  ✓', name); */ }
  catch (e) { fail++; console.log('  ✗', name, '->', e.message); }
}
const click = id => document.getElementById(id).dispatchEvent(new window.Event('click', { bubbles: true }));
const key = k => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true }));

test('player constructed', () => { if (!L) throw new Error('window.lumen missing'); });
test('shortcuts grid built', () => { if (!document.getElementById('scGrid').children.length) throw new Error('empty'); });
test('speed menu built', () => { if (document.querySelectorAll('.speed-options button').length !== 9) throw new Error('count'); });

test('addUrl + play()', () => { L.addUrl('http://localhost/x.mp4'); if (L.playlist.length !== 1) throw new Error('not added'); });
test('state -> loading', () => { if (L.app.dataset.state !== 'loading') throw new Error(L.app.dataset.state); });
test('playlist rendered', () => { if (!document.querySelectorAll('.pl-item').length) throw new Error('no items'); });

// simulate metadata so duration-dependent code runs
L.video.duration = 120;
test('loadedmetadata handler', () => L.video.dispatchEvent(new window.Event('loadedmetadata')));
test('timeupdate handler', () => L.video.dispatchEvent(new window.Event('timeupdate')));
test('updateProgress', () => { L.video.currentTime = 30; L.updateProgress(); });

test('toggle settings menu', () => click('btnSettings'));
test('toggle speed menu', () => click('btnSpeed'));
test('pick a speed', () => document.querySelector('.speed-options button[data-speed="1.5"]').dispatchEvent(new window.Event('click', { bubbles: true })));
test('speed set to 1.5', () => { if (L.video.playbackRate !== 1.5) throw new Error(L.video.playbackRate); });

['fxBrightness','fxContrast','fxSaturate','fxHue','fxZoom','subSize'].forEach(id =>
  test('fx input ' + id, () => { const el = document.getElementById(id); el.value = 120; el.dispatchEvent(new window.Event('input', { bubbles: true })); }));
test('rotate', () => click('btnRotate'));
test('flipH', () => click('btnFlipH'));
test('fit segment', () => document.querySelector('#segFit button[data-val="cover"]').dispatchEvent(new window.Event('click', { bubbles: true })));
test('resetFx', () => click('btnResetFx'));

test('mute toggle', () => click('btnMute'));
test('volume up via key', () => key('ArrowUp'));
test('loop toggle', () => click('btnLoop'));
test('A-B set A', () => click('btnAB'));
test('A-B set B', () => { L.video.currentTime = 60; click('btnAB'); });
test('A-B active', () => { if (!L.el.seekAB.classList.contains('show')) throw new Error('not shown'); });
test('capture frame', () => click('btnCapture'));
test('captions toggle (opens picker)', () => click('btnCaptions'));
test('theater toggle', () => click('btnTheater'));
test('pip toggle', () => click('btnPip'));
test('fullscreen toggle', () => click('btnFs'));
test('playlist toggle', () => click('btnPlaylistToggle'));
test('shuffle', () => click('btnShuffle'));
test('repeat', () => click('btnRepeat'));
test('time display toggle', () => click('timeDisplay'));
test('help modal', () => click('btnHelp'));

// keyboard battery
['k',' ','j','l','m','f','t','i','c','r','p','P','N',',','.','[',']','>','<','0','5','9','Home','End','+','-','?','Escape'].forEach(k =>
  test('key ' + JSON.stringify(k), () => key(k)));

// subtitle parsing
test('VTT parse', () => {
  const cues = L.parseVtt('WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nHello world\n\n00:00:05.000 --> 00:00:07.000\nSecond line');
  if (cues.length !== 2) throw new Error('got ' + cues.length);
  if (cues[0].text !== 'Hello world') throw new Error('text: ' + cues[0].text);
});
test('SRT->VTT parse', () => {
  const vtt = L.srtToVtt('1\n00:00:01,000 --> 00:00:04,000\nSub one\n');
  const cues = L.parseVtt(vtt);
  if (cues.length !== 1 || Math.abs(cues[0].start - 1) > 0.001) throw new Error('bad srt parse');
});
test('fmtTime', () => {
  const f = window.eval('typeof fmtTime') === 'function';
  // fmtTime is module-scoped; test via behavior instead
  if (L.el.curTime.textContent === '') throw new Error('no time text');
});

test('next track (auto, finishes)', () => L.video.dispatchEvent(new window.Event('ended')));
test('close video resets', () => { click('btnClose'); if (L.app.dataset.state !== 'idle' || L.playlist.length !== 0) throw new Error('not reset'); });

console.log('\n──────────────────────────────');
console.log(`  PASS: ${pass}   FAIL: ${fail}   JS errors: ${errors.length}`);
if (errors.length) errors.forEach(e => console.log('   !', e));
console.log('──────────────────────────────');
process.exit(fail || errors.length ? 1 : 0);
