/* ============================================================
   LUMEN — app.js
   A dependency-free, feature-rich video player.
   ============================================================ */
'use strict';

/* ----------------------- helpers ----------------------- */
const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function fmtTime(s) {
  if (!isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return (h ? h + ':' : '') + mm + ':' + String(sec).padStart(2, '0');
}

const VIDEO_EXT = /\.(mp4|webm|ogg|ogv|mov|m4v|mkv|avi|wmv|flv|3gp|ts|m3u8)$/i;

/* ============================================================
   LUMEN PLAYER
   ============================================================ */
class Lumen {
  constructor() {
    /* element cache */
    this.app   = $('#app');
    this.video = $('#video');
    this.thumbVideo = $('#thumbVideo');
    this.player = $('#player');

    this.playlist = [];        // { name, src, file?, url?, duration, thumb? }
    this.index = -1;
    this.repeatMode = 'off';   // off | all | one
    this.shuffle = false;
    this.abLoop = { a: null, b: null };
    this.transform = { rotate: 0, flipH: false, flipV: false, zoom: 1, fit: 'contain' };
    this.fx = { brightness: 100, contrast: 100, saturate: 100, hue: 0 };
    this.cues = [];
    this.subsOn = false;
    this.subScale = 1;
    this.chapters = [];
    this.showRemaining = false;
    this.controlsTimer = null;
    this.rafId = null;
    this.thumbReady = false;
    this.savePosTimer = 0;

    this.settings = this.loadSettings();

    this.cacheControls();
    this.buildSpeedMenu();
    this.buildShortcuts();
    this.bindGlobal();
    this.bindPlayer();
    this.bindControls();
    this.bindMenus();
    this.bindKeyboard();
    this.bindGestures();
    this.applyStoredSettings();
    this.checkCapabilities();
  }

  cacheControls() {
    const ids = ['landing','dropzone','btnBrowse','btnOpenUrl','btnSample','btnClose',
      'btnPlay','bigPlay','centerPulse','spinner','btnPrev','btnNext','btnBack','btnFwd',
      'volume','btnMute','volumeSlider','volumeFill','volumeThumb','timeDisplay','curTime','durTime',
      'seek','seekBuffered','seekAB','seekHover','seekProgress','seekThumb','chapterMarkers',
      'seekTooltip','seekPreview','seekTime','seekChapterLabel',
      'btnSpeed','speedLabel','speedMenu','speedOptions','speedFine','btnLoop','btnAB','btnCapture',
      'btnCaptions','btnSettings','settingsMenu','btnPip','btnTheater','btnFs',
      'videoTitle','btnPlaylistToggle','btnHelp','subtitleLayer',
      'playlist','plCount','btnShuffle','btnRepeat','repeatOne','btnAddToPlaylist','btnAddToPlaylist2',
      'btnPlaylistClose','playlistItems','playlistEmpty',
      'urlModal','urlInput','urlCancel','urlOpen','shortcutsModal','scClose','scGrid',
      'fileInput','folderInput','subInput','toasts','dragOverlay',
      'fxBrightness','fxBrightnessV','fxContrast','fxContrastV','fxSaturate','fxSaturateV','fxHue','fxHueV',
      'segFit','btnRotate','btnFlipH','btnFlipV','fxZoom','fxZoomV','subSize','subSizeV','btnLoadSubs',
      'optAutoplay','optRemember','optViz','btnResetFx'];
    this.el = {};
    ids.forEach(id => this.el[id] = document.getElementById(id));
  }

  /* ====================================================
     SETTINGS PERSISTENCE
     ==================================================== */
  loadSettings() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem('lumen.settings') || '{}'); } catch (_) {}
    return Object.assign({ volume: 1, muted: false, speed: 1, autoplay: true, remember: true, viz: false }, s);
  }
  saveSettings() {
    try { localStorage.setItem('lumen.settings', JSON.stringify(this.settings)); } catch (_) {}
  }
  posKey(item) {
    if (!item) return null;
    return 'lumen.pos.' + (item.url || (item.name + ':' + (item.size || 0)));
  }
  savePosition() {
    if (!this.settings.remember) return;
    const item = this.playlist[this.index];
    const key = this.posKey(item);
    if (!key || !isFinite(this.video.duration)) return;
    const t = this.video.currentTime;
    try {
      if (t > 3 && t < this.video.duration * 0.97) localStorage.setItem(key, String(t));
      else localStorage.removeItem(key);
    } catch (_) {}
  }
  getSavedPosition(item) {
    if (!this.settings.remember) return 0;
    const key = this.posKey(item);
    if (!key) return 0;
    try { return parseFloat(localStorage.getItem(key)) || 0; } catch (_) { return 0; }
  }

  applyStoredSettings() {
    this.video.volume = this.settings.volume;
    this.video.muted = this.settings.muted;
    this.setSpeed(this.settings.speed, true);
    this.el.optAutoplay.checked = this.settings.autoplay;
    this.el.optRemember.checked = this.settings.remember;
    this.el.optViz.checked = this.settings.viz;
    this.updateVolumeUI();
  }

  checkCapabilities() {
    if (!('pictureInPictureEnabled' in document) || !document.pictureInPictureEnabled) {
      this.el.btnPip.style.display = 'none';
    }
  }

  /* ====================================================
     FILE / SOURCE LOADING
     ==================================================== */
  filesToItems(fileList) {
    return [...fileList]
      .filter(f => f.type.startsWith('video/') || VIDEO_EXT.test(f.name))
      .map(f => ({ name: f.name.replace(VIDEO_EXT, ''), file: f, src: URL.createObjectURL(f), size: f.size }));
  }

  addFiles(fileList, { autoplay = true } = {}) {
    const items = this.filesToItems(fileList);
    if (!items.length) { this.toast('No playable video files found', 'warn'); return; }
    const wasEmpty = this.playlist.length === 0;
    this.playlist.push(...items);
    this.renderPlaylist();
    this.toast(`Added ${items.length} video${items.length > 1 ? 's' : ''}`);
    if (wasEmpty && autoplay) this.play(0);
  }

  addUrl(url, { autoplay = true } = {}) {
    if (!url) return;
    let name = 'Stream';
    try { name = decodeURIComponent(url.split('/').pop().split('?')[0]) || 'Stream'; } catch (_) {}
    const item = { name: name.replace(VIDEO_EXT, ''), src: url, url };
    const wasEmpty = this.playlist.length === 0;
    this.playlist.push(item);
    this.renderPlaylist();
    if (wasEmpty && autoplay) this.play(this.playlist.length - 1);
  }

  play(i) {
    if (i < 0 || i >= this.playlist.length) return;
    this.index = i;
    const item = this.playlist[i];
    this.app.dataset.state = 'loading';
    this.clearAB();
    this.video.src = item.src;
    this.thumbReady = false;
    this.thumbVideo.src = item.src;
    this.el.videoTitle.textContent = item.name;
    document.title = item.name + ' — LUMEN';
    this.video.load();
    const resume = this.getSavedPosition(item);
    const onMeta = () => {
      if (resume > 0) { this.video.currentTime = resume; this.toast('Resumed where you left off'); }
      this.video.play().catch(() => { this.app.dataset.state = 'paused'; });
      this.video.removeEventListener('loadedmetadata', onMeta);
    };
    this.video.addEventListener('loadedmetadata', onMeta);
    this.renderPlaylist();
    this.showControls();
    if (this.settings.viz) this.enableViz();
  }

  next(auto = false) {
    if (!this.playlist.length) return;
    if (this.repeatMode === 'one' && auto) { this.video.currentTime = 0; this.video.play(); return; }
    let n;
    if (this.shuffle) {
      if (this.playlist.length === 1) n = this.index;
      else { do { n = Math.floor(Math.random() * this.playlist.length); } while (n === this.index); }
    } else {
      n = this.index + 1;
      if (n >= this.playlist.length) {
        if (this.repeatMode === 'all') n = 0;
        else { if (auto) this.toast('Playlist finished'); return; }
      }
    }
    this.play(n);
  }
  prev() {
    if (!this.playlist.length) return;
    if (this.video.currentTime > 3) { this.video.currentTime = 0; return; }
    let n = this.index - 1;
    if (n < 0) n = this.repeatMode === 'all' ? this.playlist.length - 1 : 0;
    this.play(n);
  }

  closeVideo() {
    this.video.pause();
    this.savePosition();
    this.playlist.forEach(it => { if (it.file) URL.revokeObjectURL(it.src); });
    this.playlist = [];
    this.index = -1;
    this.renderPlaylist();
    this.video.removeAttribute('src');
    this.thumbVideo.removeAttribute('src');
    this.video.load();
    this.clearAB();
    this.cues = []; this.subsOn = false; this.el.btnCaptions.classList.remove('active');
    this.app.dataset.state = 'idle';
    this.player.classList.remove('playlist-open', 'controls-visible');
    this.el.btnPlaylistToggle.classList.remove('active');
    this.app.classList.remove('theater');
    if (document.fullscreenElement) document.exitFullscreen();
    document.title = 'LUMEN — The Last Video Player';
    cancelAnimationFrame(this.rafId);
  }

  /* ====================================================
     PLAYBACK
     ==================================================== */
  togglePlay() {
    if (this.app.dataset.state === 'idle') return;
    if (this.video.paused) this.video.play(); else this.video.pause();
  }
  pulse(type) {
    const p = this.el.centerPulse;
    p.innerHTML = type === 'play'
      ? '<svg viewBox="0 0 24 24"><path d="M7 5l13 7-13 7z"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M7 4h4v16H7zM13 4h4v16h-4z"/></svg>';
    p.classList.remove('go'); void p.offsetWidth; p.classList.add('go');
  }
  seekBy(sec) {
    if (!isFinite(this.video.duration)) return;
    this.video.currentTime = clamp(this.video.currentTime + sec, 0, this.video.duration);
    this.flashTap(sec > 0 ? 'right' : 'left');
  }
  seekTo(ratio) {
    if (!isFinite(this.video.duration)) return;
    this.video.currentTime = clamp(ratio, 0, 1) * this.video.duration;
  }
  stepFrame(dir) {
    if (!this.video.paused) this.video.pause();
    const fps = 30; // assumed; exact frame stepping isn't exposed by the API
    this.video.currentTime = clamp(this.video.currentTime + dir / fps, 0, this.video.duration);
    this.toast((dir > 0 ? 'Next' : 'Previous') + ' frame');
  }

  setSpeed(rate, silent = false) {
    rate = clamp(rate, 0.1, 4);
    rate = Math.round(rate * 100) / 100;
    this.video.playbackRate = rate;
    this.settings.speed = rate;
    this.saveSettings();
    this.el.speedLabel.textContent = (Number.isInteger(rate) ? rate : rate.toString().replace(/0$/, '')) + '×';
    if (this.el.speedFine) this.el.speedFine.textContent = rate.toFixed(2) + '×';
    $$('.speed-options button').forEach(b => b.classList.toggle('active', parseFloat(b.dataset.speed) === rate));
    if (!silent) this.toast('Speed ' + rate + '×');
  }

  /* ====================================================
     VOLUME
     ==================================================== */
  setVolume(v) {
    v = clamp(v, 0, 1);
    this.video.volume = v;
    if (v > 0) this.video.muted = false;
    this.settings.volume = v; this.settings.muted = this.video.muted;
    this.saveSettings();
    this.updateVolumeUI();
  }
  toggleMute() {
    this.video.muted = !this.video.muted;
    this.settings.muted = this.video.muted; this.saveSettings();
    this.updateVolumeUI();
    this.toast(this.video.muted ? 'Muted' : 'Unmuted');
  }
  updateVolumeUI() {
    const v = this.video.muted ? 0 : this.video.volume;
    this.el.volumeFill.style.width = (v * 100) + '%';
    this.el.volumeThumb.style.left = (v * 100) + '%';
    this.player.dataset.vol = this.video.muted || v === 0 ? 'mute' : (v < 0.5 ? 'low' : 'high');
  }

  /* ====================================================
     SEEK BAR + PREVIEW
     ==================================================== */
  ratioFromEvent(e) {
    const rect = this.el.seek.querySelector('.seek-track').getBoundingClientRect();
    const x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
    return clamp(x / rect.width, 0, 1);
  }
  updateProgress() {
    const d = this.video.duration;
    if (!isFinite(d) || d === 0) return;
    const r = this.video.currentTime / d;
    this.el.seekProgress.style.width = (r * 100) + '%';
    this.el.seekThumb.style.left = (r * 100) + '%';
    this.el.curTime.textContent = fmtTime(this.video.currentTime);
    if (this.showRemaining) this.el.durTime.textContent = '-' + fmtTime(d - this.video.currentTime);
    else this.el.durTime.textContent = fmtTime(d);
  }
  updateBuffered() {
    const d = this.video.duration;
    if (!isFinite(d) || !this.video.buffered.length) return;
    let end = 0;
    for (let i = 0; i < this.video.buffered.length; i++) {
      if (this.video.buffered.start(i) <= this.video.currentTime) end = this.video.buffered.end(i);
    }
    this.el.seekBuffered.style.width = clamp(end / d * 100, 0, 100) + '%';
  }
  hoverSeek(e) {
    const r = this.ratioFromEvent(e);
    const d = this.video.duration;
    if (!isFinite(d)) return;
    const t = r * d;
    this.el.seekHover.style.width = (r * 100) + '%';
    this.el.seekTime.textContent = fmtTime(t);
    const tip = this.el.seekTooltip;
    const trackRect = this.el.seek.getBoundingClientRect();
    const px = clamp(r * trackRect.width, 90, trackRect.width - 90);
    tip.style.left = px + 'px';
    // chapter label
    const ch = this.chapterAt(t);
    this.el.seekChapterLabel.textContent = ch ? ch.title : '';
    this.renderThumb(t);
  }
  renderThumb(t) {
    if (!this.thumbReady) { this.el.seekPreview.classList.add('empty'); return; }
    if (this._thumbBusy) { this._thumbPending = t; return; }
    this._thumbBusy = true;
    const tv = this.thumbVideo;
    const draw = () => {
      try {
        const c = this.el.seekPreview, ctx = c.getContext('2d');
        ctx.drawImage(tv, 0, 0, c.width, c.height);
        c.classList.remove('empty');
      } catch (_) { this.el.seekPreview.classList.add('empty'); this.thumbReady = false; }
      tv.removeEventListener('seeked', draw);
      this._thumbBusy = false;
      if (this._thumbPending != null) { const n = this._thumbPending; this._thumbPending = null; this.renderThumb(n); }
    };
    tv.addEventListener('seeked', draw);
    try { tv.currentTime = clamp(t, 0, (tv.duration || t) - 0.05); }
    catch (_) { this._thumbBusy = false; }
  }

  /* ====================================================
     A-B LOOP
     ==================================================== */
  toggleAB() {
    if (this.abLoop.a == null) {
      this.abLoop.a = this.video.currentTime;
      this.el.btnAB.classList.add('active');
      this.toast('Loop point A set at ' + fmtTime(this.abLoop.a));
    } else if (this.abLoop.b == null) {
      if (this.video.currentTime <= this.abLoop.a) { this.toast('Point B must be after A', 'warn'); return; }
      this.abLoop.b = this.video.currentTime;
      this.toast('A–B loop active');
      this.renderAB();
    } else {
      this.clearAB();
      this.toast('A–B loop cleared');
    }
  }
  clearAB() {
    this.abLoop = { a: null, b: null };
    this.el.btnAB.classList.remove('active');
    this.el.seekAB.classList.remove('show');
  }
  renderAB() {
    const d = this.video.duration;
    if (!isFinite(d) || this.abLoop.a == null || this.abLoop.b == null) return;
    const a = this.abLoop.a / d * 100, b = this.abLoop.b / d * 100;
    this.el.seekAB.style.left = a + '%';
    this.el.seekAB.style.width = (b - a) + '%';
    this.el.seekAB.classList.add('show');
  }

  /* ====================================================
     FRAME CAPTURE
     ==================================================== */
  capture() {
    if (this.app.dataset.state === 'idle') return;
    const c = document.createElement('canvas');
    c.width = this.video.videoWidth; c.height = this.video.videoHeight;
    if (!c.width) { this.toast('Nothing to capture yet', 'warn'); return; }
    try {
      c.getContext('2d').drawImage(this.video, 0, 0);
      c.toBlob(blob => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = (this.playlist[this.index]?.name || 'frame') + '_' + fmtTime(this.video.currentTime).replace(/:/g, '-') + '.png';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        this.toast('Frame captured 📸');
      }, 'image/png');
    } catch (_) {
      this.toast("Can't capture — source blocks it (CORS)", 'warn');
    }
  }

  /* ====================================================
     SUBTITLES (VTT / SRT)
     ==================================================== */
  loadSubFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      let text = reader.result;
      if (/\.srt$/i.test(file.name)) text = this.srtToVtt(text);
      this.cues = this.parseVtt(text);
      if (this.cues.length) { this.subsOn = true; this.el.btnCaptions.classList.add('active'); this.toast(`Loaded ${this.cues.length} subtitles`); }
      else this.toast('No subtitles found in file', 'warn');
    };
    reader.readAsText(file);
  }
  srtToVtt(t) {
    return 'WEBVTT\n\n' + t.replace(/\r/g, '').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  }
  parseTime(s) {
    const parts = s.trim().split(':');
    let sec = 0;
    if (parts.length === 3) sec = (+parts[0]) * 3600 + (+parts[1]) * 60 + parseFloat(parts[2]);
    else if (parts.length === 2) sec = (+parts[0]) * 60 + parseFloat(parts[1]);
    return sec;
  }
  parseVtt(text) {
    const cues = [];
    const blocks = text.replace(/\r/g, '').replace(/^WEBVTT.*?\n/, '').split(/\n\n+/);
    for (const block of blocks) {
      const lines = block.split('\n').filter(Boolean);
      const tl = lines.find(l => l.includes('-->'));
      if (!tl) continue;
      const [s, e] = tl.split('-->');
      const start = this.parseTime(s);
      const end = this.parseTime(e.split(/\s+/)[0]);
      const idx = lines.indexOf(tl);
      const txt = lines.slice(idx + 1).join('\n').replace(/<[^>]+>/g, '');
      if (txt) cues.push({ start, end, text: txt });
    }
    return cues.sort((a, b) => a.start - b.start);
  }
  toggleCaptions() {
    if (!this.cues.length) { this.el.subInput.click(); return; }
    this.subsOn = !this.subsOn;
    this.el.btnCaptions.classList.toggle('active', this.subsOn);
    if (!this.subsOn) this.el.subtitleLayer.innerHTML = '';
    this.toast(this.subsOn ? 'Subtitles on' : 'Subtitles off');
  }
  renderSubs() {
    if (!this.subsOn) return;
    const t = this.video.currentTime;
    const active = this.cues.filter(c => t >= c.start && t <= c.end);
    const html = active.map(c => `<div class="cue">${this.escapeHtml(c.text)}</div>`).join('');
    if (this.el.subtitleLayer.dataset.cur !== html) {
      this.el.subtitleLayer.innerHTML = html;
      this.el.subtitleLayer.dataset.cur = html;
    }
  }
  escapeHtml(s) { return s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }

  /* ====================================================
     CHAPTERS
     ==================================================== */
  chapterAt(t) {
    let cur = null;
    for (const c of this.chapters) if (t >= c.start) cur = c; else break;
    return cur;
  }
  renderChapters() {
    const d = this.video.duration;
    this.el.chapterMarkers.innerHTML = '';
    if (!isFinite(d) || !this.chapters.length) return;
    for (const c of this.chapters) {
      if (c.start <= 0) continue;
      const tick = document.createElement('div');
      tick.className = 'chapter-tick';
      tick.style.left = (c.start / d * 100) + '%';
      this.el.chapterMarkers.appendChild(tick);
    }
  }

  /* ====================================================
     TRANSFORM + FILTERS
     ==================================================== */
  applyFx() {
    this.video.style.filter =
      `brightness(${this.fx.brightness}%) contrast(${this.fx.contrast}%) saturate(${this.fx.saturate}%) hue-rotate(${this.fx.hue}deg)`;
  }
  applyTransform() {
    const t = this.transform;
    this.video.style.objectFit = t.fit;
    this.video.style.transform =
      `rotate(${t.rotate}deg) scale(${t.zoom * (t.flipH ? -1 : 1)}, ${t.zoom * (t.flipV ? -1 : 1)})`;
  }
  resetFx() {
    this.fx = { brightness: 100, contrast: 100, saturate: 100, hue: 0 };
    this.transform = { rotate: 0, flipH: false, flipV: false, zoom: 1, fit: 'contain' };
    this.subScale = 1;
    this.el.fxBrightness.value = 100; this.el.fxContrast.value = 100; this.el.fxSaturate.value = 100;
    this.el.fxHue.value = 0; this.el.fxZoom.value = 100; this.el.subSize.value = 100;
    ['fxBrightnessV','fxContrastV','fxSaturateV'].forEach(id => this.el[id].textContent = '100%');
    this.el.fxHueV.textContent = '0°'; this.el.fxZoomV.textContent = '100%'; this.el.subSizeV.textContent = '100%';
    this.el.subtitleLayer.style.setProperty('--sub-scale', 1);
    $$('#segFit button').forEach(b => b.classList.toggle('active', b.dataset.val === 'contain'));
    this.applyFx(); this.applyTransform();
    this.toast('Adjustments reset');
  }

  /* ====================================================
     MODES: theater / fullscreen / PiP
     ==================================================== */
  toggleTheater() {
    this.app.classList.toggle('theater');
    this.toast(this.app.classList.contains('theater') ? 'Theater mode' : 'Default view');
  }
  toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else this.app.requestFullscreen?.().catch(() => this.toast('Fullscreen blocked', 'warn'));
  }
  async togglePip() {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await this.video.requestPictureInPicture();
    } catch (_) { this.toast('Picture-in-Picture unavailable', 'warn'); }
  }

  /* ====================================================
     AUDIO VISUALIZER (ambient glow)
     ==================================================== */
  enableViz() {
    if (this.audioCtx) { this.player.classList.add('viz-on'); return; }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new Ctx();
      this.srcNode = this.audioCtx.createMediaElementSource(this.video);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      this.srcNode.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.player.classList.add('viz-on');
    } catch (_) {
      this.audioCtx = null;
      this.settings.viz = false; this.el.optViz.checked = false;
      this.toast('Visualizer unavailable for this source', 'warn');
    }
  }
  disableViz() { this.player.classList.remove('viz-on'); this.player.style.removeProperty('--viz-glow'); }
  updateViz() {
    if (!this.settings.viz || !this.analyser) return;
    this.analyser.getByteFrequencyData(this.freqData);
    let sum = 0;
    for (let i = 0; i < this.freqData.length; i++) sum += this.freqData[i];
    const avg = sum / this.freqData.length;       // 0..255
    const glow = 30 + (avg / 255) * 70;            // px
    this.player.style.setProperty('--viz-glow', glow.toFixed(0) + 'px');
  }

  /* ====================================================
     CONTROLS VISIBILITY
     ==================================================== */
  showControls() {
    this.player.classList.add('controls-visible');
    this.player.classList.remove('hide-cursor');
    clearTimeout(this.controlsTimer);
    if (this.app.dataset.state === 'playing' && !this.anyMenuOpen()) {
      this.controlsTimer = setTimeout(() => this.hideControls(), 2800);
    }
  }
  hideControls() {
    if (this.app.dataset.state !== 'playing' || this.anyMenuOpen()) return;
    this.player.classList.remove('controls-visible');
    this.player.classList.add('hide-cursor');
  }
  anyMenuOpen() {
    return this.el.speedMenu.classList.contains('open') ||
           this.el.settingsMenu.classList.contains('open') ||
           this.player.classList.contains('playlist-open');
  }

  /* ====================================================
     PLAYLIST UI
     ==================================================== */
  renderPlaylist() {
    this.el.plCount.textContent = this.playlist.length;
    this.el.playlist.classList.toggle('empty', this.playlist.length === 0);
    const list = this.el.playlistItems;
    list.innerHTML = '';
    this.playlist.forEach((item, i) => {
      const li = document.createElement('li');
      li.className = 'pl-item' + (i === this.index ? ' active' : '');
      li.innerHTML = `
        <div class="pl-thumb" ${item.thumb ? `style="background-image:url(${item.thumb})"` : ''}>
          ${!item.thumb ? '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>' : ''}
          <div class="pl-playing"><div class="pl-eq"><span></span><span></span><span></span></div></div>
        </div>
        <div class="pl-meta">
          <div class="pl-name">${this.escapeHtml(item.name)}</div>
          <div class="pl-dur">${item.duration ? fmtTime(item.duration) : (item.url ? 'Stream' : 'Local file')}</div>
        </div>
        <button class="icon-btn small pl-remove" title="Remove" data-remove="${i}">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>`;
      li.addEventListener('click', e => { if (!e.target.closest('[data-remove]')) this.play(i); });
      list.appendChild(li);
    });
    list.querySelectorAll('[data-remove]').forEach(btn => {
      btn.addEventListener('click', e => { e.stopPropagation(); this.removeFromPlaylist(+btn.dataset.remove); });
    });
  }
  removeFromPlaylist(i) {
    const removingCurrent = i === this.index;
    const item = this.playlist[i];
    if (item?.file) URL.revokeObjectURL(item.src);
    this.playlist.splice(i, 1);
    if (i < this.index) this.index--;
    else if (removingCurrent) {
      if (this.playlist.length === 0) { this.closeVideo(); this.index = -1; }
      else { this.index = Math.min(this.index, this.playlist.length - 1); this.play(this.index); }
    }
    this.renderPlaylist();
  }
  generateThumb(item, i) {
    // best-effort poster for playlist tiles using the hidden video
    if (item.thumb || !item.src) return;
    const v = document.createElement('video');
    v.muted = true; v.preload = 'metadata'; v.src = item.src;
    v.addEventListener('loadeddata', () => {
      try {
        v.currentTime = Math.min(2, (v.duration || 4) / 3);
      } catch (_) {}
    });
    v.addEventListener('seeked', () => {
      try {
        const c = document.createElement('canvas');
        c.width = 168; c.height = 96;
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        item.thumb = c.toDataURL('image/jpeg', 0.6);
        item.duration = v.duration;
        this.renderPlaylist();
      } catch (_) {}
      v.src = '';
    });
  }

  togglePlaylist(force) {
    const open = force != null ? force : !this.player.classList.contains('playlist-open');
    this.player.classList.toggle('playlist-open', open);
    this.el.btnPlaylistToggle.classList.toggle('active', open);
    if (open) this.showControls();
  }

  /* ====================================================
     TOASTS
     ==================================================== */
  toast(msg, type = 'info', ttl = 2000) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.style.setProperty('--ttl', (ttl / 1000) + 's');
    const ico = type === 'warn' ? '⚠️' : '';
    t.innerHTML = (ico ? `<span class="t-ico">${ico}</span>` : '') + `<span>${this.escapeHtml(msg)}</span>`;
    this.el.toasts.appendChild(t);
    setTimeout(() => t.remove(), ttl + 450);
  }
  flashTap(side) {
    const z = side === 'right' ? $('.tap-right') : $('.tap-left');
    z.classList.remove('flash'); void z.offsetWidth; z.classList.add('flash');
  }

  /* ====================================================
     EVENT BINDINGS
     ==================================================== */
  bindGlobal() {
    const e = this.el;
    e.btnBrowse.addEventListener('click', () => e.fileInput.click());
    e.dropzone.addEventListener('click', () => e.fileInput.click());
    e.dropzone.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); e.fileInput.click(); } });
    e.fileInput.addEventListener('change', () => { if (e.fileInput.files.length) this.addFiles(e.fileInput.files); e.fileInput.value = ''; });
    e.folderInput.addEventListener('change', () => { if (e.folderInput.files.length) this.addFiles(e.folderInput.files); e.folderInput.value = ''; });
    e.subInput.addEventListener('change', () => { if (e.subInput.files[0]) this.loadSubFile(e.subInput.files[0]); e.subInput.value = ''; });

    e.btnSample.addEventListener('click', () => this.addUrl('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4'));

    // URL modal
    e.btnOpenUrl.addEventListener('click', () => this.openModal('urlModal', () => e.urlInput.focus()));
    e.urlCancel.addEventListener('click', () => this.closeModal('urlModal'));
    e.urlOpen.addEventListener('click', () => { this.addUrl(e.urlInput.value.trim()); e.urlInput.value = ''; this.closeModal('urlModal'); });
    e.urlInput.addEventListener('keydown', ev => { if (ev.key === 'Enter') e.urlOpen.click(); });

    // help
    e.btnHelp.addEventListener('click', () => this.openModal('shortcutsModal'));
    e.scClose.addEventListener('click', () => this.closeModal('shortcutsModal'));
    $$('.modal').forEach(m => m.addEventListener('click', ev => { if (ev.target === m) this.closeModal(m.id); }));

    // drag & drop (whole window)
    let dragDepth = 0;
    window.addEventListener('dragenter', ev => { ev.preventDefault(); if (++dragDepth === 1 && hasFiles(ev)) e.dragOverlay.classList.add('show'); });
    window.addEventListener('dragover', ev => ev.preventDefault());
    window.addEventListener('dragleave', ev => { ev.preventDefault(); if (--dragDepth <= 0) { dragDepth = 0; e.dragOverlay.classList.remove('show'); } });
    window.addEventListener('drop', ev => {
      ev.preventDefault(); dragDepth = 0; e.dragOverlay.classList.remove('show');
      if (ev.dataTransfer.files.length) this.addFiles(ev.dataTransfer.files);
      else { const url = ev.dataTransfer.getData('text'); if (url) this.addUrl(url); }
    });
    function hasFiles(ev) { return ev.dataTransfer && [...ev.dataTransfer.types].includes('Files'); }

    window.addEventListener('beforeunload', () => this.savePosition());
  }

  bindPlayer() {
    const v = this.video, e = this.el;

    v.addEventListener('play', () => { this.app.dataset.state = 'playing'; this.pulse('play'); this.startLoop(); this.audioCtx?.resume?.(); this.showControls(); });
    v.addEventListener('pause', () => { if (this.app.dataset.state !== 'idle') { this.app.dataset.state = 'paused'; this.pulse('pause'); this.showControls(); this.savePosition(); } cancelAnimationFrame(this.rafId); });
    v.addEventListener('waiting', () => this.player.classList.add('buffering'));
    v.addEventListener('playing', () => this.player.classList.remove('buffering'));
    v.addEventListener('canplay', () => this.player.classList.remove('buffering'));
    v.addEventListener('loadedmetadata', () => { v.playbackRate = this.settings.speed; this.updateProgress(); this.renderChapters(); this.applyFx(); this.applyTransform(); this.generateThumb(this.playlist[this.index], this.index); });
    v.addEventListener('durationchange', () => this.updateProgress());
    v.addEventListener('progress', () => this.updateBuffered());
    v.addEventListener('timeupdate', () => { this.updateBuffered(); if (v.paused) { this.updateProgress(); this.renderSubs(); } });
    v.addEventListener('volumechange', () => this.updateVolumeUI());
    v.addEventListener('ratechange', () => { /* keep label in sync if changed externally */ });
    v.addEventListener('ended', () => {
      if (this.repeatMode === 'one') { this.video.currentTime = 0; this.video.play(); return; }
      if (this.settings.autoplay || this.repeatMode === 'all') this.next(true);
    });
    v.addEventListener('error', () => { if (v.currentSrc) { this.toast('Could not play this video', 'warn', 3000); this.app.dataset.state = this.playlist.length ? 'paused' : 'idle'; } });
    v.addEventListener('enterpictureinpicture', () => e.btnPip.classList.add('active'));
    v.addEventListener('leavepictureinpicture', () => e.btnPip.classList.remove('active'));

    this.thumbVideo.addEventListener('loadeddata', () => { this.thumbReady = true; });
    this.thumbVideo.addEventListener('error', () => { this.thumbReady = false; });

    document.addEventListener('fullscreenchange', () => this.app.classList.toggle('is-fs', !!document.fullscreenElement));

    // show controls on movement
    ['mousemove', 'touchstart', 'pointerdown'].forEach(ev =>
      this.player.addEventListener(ev, () => this.showControls(), { passive: true }));
    this.player.addEventListener('mouseleave', () => { if (this.app.dataset.state === 'playing') this.hideControls(); });
  }

  startLoop() {
    cancelAnimationFrame(this.rafId);
    const tick = () => {
      this.updateProgress();
      this.renderSubs();
      this.updateViz();
      if (this.abLoop.a != null && this.abLoop.b != null && this.video.currentTime >= this.abLoop.b) {
        this.video.currentTime = this.abLoop.a;
      }
      // throttle position save (~ every 5s)
      if (performance.now() - this.savePosTimer > 5000) { this.savePosTimer = performance.now(); this.savePosition(); }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  bindControls() {
    const e = this.el;
    e.btnPlay.addEventListener('click', () => this.togglePlay());
    e.bigPlay.addEventListener('click', () => this.togglePlay());
    e.btnClose.addEventListener('click', () => this.closeVideo());
    e.btnPrev.addEventListener('click', () => this.prev());
    e.btnNext.addEventListener('click', () => this.next());
    e.btnBack.addEventListener('click', () => this.seekBy(-10));
    e.btnFwd.addEventListener('click', () => this.seekBy(10));
    e.btnMute.addEventListener('click', () => this.toggleMute());
    e.btnLoop.addEventListener('click', () => {
      this.video.loop = !this.video.loop;
      e.btnLoop.classList.toggle('active', this.video.loop);
      this.toast(this.video.loop ? 'Loop on' : 'Loop off');
    });
    e.btnAB.addEventListener('click', () => this.toggleAB());
    e.btnCapture.addEventListener('click', () => this.capture());
    e.btnCaptions.addEventListener('click', () => this.toggleCaptions());
    e.btnPip.addEventListener('click', () => this.togglePip());
    e.btnTheater.addEventListener('click', () => this.toggleTheater());
    e.btnFs.addEventListener('click', () => this.toggleFullscreen());
    e.timeDisplay.addEventListener('click', () => { this.showRemaining = !this.showRemaining; this.updateProgress(); });

    // playlist controls
    e.btnPlaylistToggle.addEventListener('click', () => this.togglePlaylist());
    e.btnPlaylistClose.addEventListener('click', () => this.togglePlaylist(false));
    e.btnAddToPlaylist.addEventListener('click', () => e.fileInput.click());
    e.btnAddToPlaylist2.addEventListener('click', () => e.fileInput.click());
    e.btnShuffle.addEventListener('click', () => {
      this.shuffle = !this.shuffle;
      e.btnShuffle.classList.toggle('active', this.shuffle);
      this.toast(this.shuffle ? 'Shuffle on' : 'Shuffle off');
    });
    e.btnRepeat.addEventListener('click', () => {
      this.repeatMode = this.repeatMode === 'off' ? 'all' : this.repeatMode === 'all' ? 'one' : 'off';
      e.btnRepeat.classList.toggle('active', this.repeatMode !== 'off');
      e.repeatOne.style.display = this.repeatMode === 'one' ? 'grid' : 'none';
      this.toast('Repeat: ' + this.repeatMode);
    });

    // SEEK interactions
    this.bindSeek();
    this.bindVolumeSlider();
  }

  bindSeek() {
    const seek = this.el.seek;
    let dragging = false;
    const onMove = e => {
      this.hoverSeek(e);
      if (dragging) this.seekTo(this.ratioFromEvent(e));
    };
    seek.addEventListener('pointermove', onMove);
    seek.addEventListener('pointerdown', e => {
      dragging = true; seek.classList.add('dragging');
      seek.setPointerCapture(e.pointerId);
      this.seekTo(this.ratioFromEvent(e));
    });
    seek.addEventListener('pointerup', e => {
      dragging = false; seek.classList.remove('dragging');
      try { seek.releasePointerCapture(e.pointerId); } catch (_) {}
    });
    seek.addEventListener('pointercancel', () => { dragging = false; seek.classList.remove('dragging'); });
    seek.addEventListener('wheel', e => { e.preventDefault(); this.seekBy(e.deltaY < 0 ? 5 : -5); }, { passive: false });
  }

  bindVolumeSlider() {
    const track = this.el.volumeSlider.querySelector('.volume-track');
    let drag = false;
    const set = e => {
      const r = track.getBoundingClientRect();
      this.setVolume(((e.touches ? e.touches[0].clientX : e.clientX) - r.left) / r.width);
    };
    track.addEventListener('pointerdown', e => { drag = true; track.setPointerCapture(e.pointerId); set(e); });
    track.addEventListener('pointermove', e => { if (drag) set(e); });
    track.addEventListener('pointerup', e => { drag = false; try { track.releasePointerCapture(e.pointerId); } catch (_) {} });
    this.el.volume.addEventListener('wheel', e => { e.preventDefault(); this.setVolume(this.video.volume + (e.deltaY < 0 ? 0.05 : -0.05)); }, { passive: false });
  }

  bindMenus() {
    const e = this.el;
    const toggleMenu = (menu, btn) => {
      const open = !menu.classList.contains('open');
      this.closeAllMenus();
      menu.classList.toggle('open', open);
      btn.classList.toggle('active', open);
      if (open) this.showControls();
    };
    e.btnSpeed.addEventListener('click', () => toggleMenu(e.speedMenu, e.btnSpeed));
    e.btnSettings.addEventListener('click', () => toggleMenu(e.settingsMenu, e.btnSettings));
    document.addEventListener('click', ev => {
      if (!ev.target.closest('.menu') && !ev.target.closest('#btnSpeed') && !ev.target.closest('#btnSettings')) this.closeAllMenus();
    });

    // speed fine buttons
    $$('[data-speed-step]').forEach(b => b.addEventListener('click', () => this.setSpeed(this.video.playbackRate + parseFloat(b.dataset.speedStep), true)));

    // FX sliders
    const fxBind = (id, key, suffix, prop) => {
      e[id].addEventListener('input', () => {
        this.fx[key] = +e[id].value;
        e[id + 'V'].textContent = e[id].value + suffix;
        this.applyFx();
      });
    };
    fxBind('fxBrightness', 'brightness', '%');
    fxBind('fxContrast', 'contrast', '%');
    fxBind('fxSaturate', 'saturate', '%');
    e.fxHue.addEventListener('input', () => { this.fx.hue = +e.fxHue.value; e.fxHueV.textContent = e.fxHue.value + '°'; this.applyFx(); });

    // transform
    e.fxZoom.addEventListener('input', () => { this.transform.zoom = e.fxZoom.value / 100; e.fxZoomV.textContent = e.fxZoom.value + '%'; this.applyTransform(); });
    e.btnRotate.addEventListener('click', () => { this.transform.rotate = (this.transform.rotate + 90) % 360; this.applyTransform(); });
    e.btnFlipH.addEventListener('click', () => { this.transform.flipH = !this.transform.flipH; this.applyTransform(); });
    e.btnFlipV.addEventListener('click', () => { this.transform.flipV = !this.transform.flipV; this.applyTransform(); });
    $$('#segFit button').forEach(b => b.addEventListener('click', () => {
      $$('#segFit button').forEach(x => x.classList.remove('active'));
      b.classList.add('active'); this.transform.fit = b.dataset.val; this.applyTransform();
    }));

    // subtitles size + load
    e.subSize.addEventListener('input', () => { this.subScale = e.subSize.value / 100; e.subSizeV.textContent = e.subSize.value + '%'; this.el.subtitleLayer.style.setProperty('--sub-scale', this.subScale); });
    e.btnLoadSubs.addEventListener('click', () => e.subInput.click());

    // behavior toggles
    e.optAutoplay.addEventListener('change', () => { this.settings.autoplay = e.optAutoplay.checked; this.saveSettings(); });
    e.optRemember.addEventListener('change', () => { this.settings.remember = e.optRemember.checked; this.saveSettings(); });
    e.optViz.addEventListener('change', () => {
      this.settings.viz = e.optViz.checked; this.saveSettings();
      if (this.settings.viz) this.enableViz(); else this.disableViz();
    });
    e.btnResetFx.addEventListener('click', () => this.resetFx());
  }
  closeAllMenus() {
    this.el.speedMenu.classList.remove('open');
    this.el.settingsMenu.classList.remove('open');
    this.el.btnSpeed.classList.remove('active');
    this.el.btnSettings.classList.remove('active');
  }

  buildSpeedMenu() {
    const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3];
    this.el.speedOptions.innerHTML = speeds.map(s =>
      `<button data-speed="${s}">${s === 1 ? 'Normal' : s + '×'}</button>`).join('');
    $$('.speed-options button').forEach(b => b.addEventListener('click', () => this.setSpeed(parseFloat(b.dataset.speed))));
  }

  /* ====================================================
     KEYBOARD
     ==================================================== */
  bindKeyboard() {
    window.addEventListener('keydown', e => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;
      // let a focused control handle its own activation (avoid double-toggle)
      if ((e.key === ' ' || e.key === 'Enter') && (tag === 'button' || tag === 'a')) return;

      // Esc handled regardless of state
      if (e.key === 'Escape') {
        if ($('.modal.open')) { this.closeModal($('.modal.open').id); return; }
        if (this.anyMenuOpen()) { this.closeAllMenus(); this.togglePlaylist(false); return; }
        if (document.fullscreenElement) document.exitFullscreen();
        return;
      }
      if (this.app.dataset.state === 'idle') {
        if (e.key.toLowerCase() === 'o') this.el.fileInput.click();
        return;
      }

      const k = e.key;
      let handled = true;
      switch (k) {
        case ' ': case 'k': case 'K': this.togglePlay(); break;
        case 'ArrowLeft': case 'j': case 'J': this.seekBy(-10); break;
        case 'ArrowRight': case 'l': case 'L': this.seekBy(10); break;
        case 'ArrowUp': this.setVolume(this.video.volume + 0.05); break;
        case 'ArrowDown': this.setVolume(this.video.volume - 0.05); break;
        case 'm': case 'M': this.toggleMute(); break;
        case 'f': case 'F': this.toggleFullscreen(); break;
        case 't': case 'T': this.toggleTheater(); break;
        case 'i': case 'I': this.togglePip(); break;
        case 'c': case 'C': this.capture(); break;
        case 'r': case 'R': this.el.btnLoop.click(); break;
        case 'p': this.togglePlaylist(); break;
        case 'P': this.prev(); break;
        case 'N': this.next(); break;
        case ',': this.stepFrame(-1); break;
        case '.': this.stepFrame(1); break;
        case '[': if (this.abLoop.a == null || this.abLoop.b != null) { this.clearAB(); } this.toggleAB(); break;
        case ']': if (this.abLoop.a != null && this.abLoop.b == null) this.toggleAB(); else this.toast('Set point A first ([)', 'warn'); break;
        case '>': this.setSpeed(this.video.playbackRate + 0.25); break;
        case '<': this.setSpeed(this.video.playbackRate - 0.25); break;
        case '?': this.openModal('shortcutsModal'); break;
        case 'Home': this.seekTo(0); break;
        case 'End': this.seekTo(0.999); break;
        default:
          if (k >= '0' && k <= '9') this.seekTo(parseInt(k) / 10);
          else if (k === '+' || k === '=') this.setSpeed(this.video.playbackRate + 0.25);
          else if (k === '-' || k === '_') this.setSpeed(this.video.playbackRate - 0.25);
          else handled = false;
      }
      if (handled) { e.preventDefault(); this.showControls(); }
    });
  }

  /* ====================================================
     TOUCH GESTURES (double-tap seek, tap to toggle)
     ==================================================== */
  bindGestures() {
    let lastTap = 0, lastZone = null;
    $$('.tap-zone').forEach(zone => {
      zone.addEventListener('click', () => {
        const now = Date.now();
        const seek = zone.dataset.seek;
        if (now - lastTap < 320 && lastZone === zone && seek) {
          this.seekBy(parseInt(seek));         // double tap → seek
          lastTap = 0;
        } else {
          if (now - lastTap < 320 && lastZone === zone) this.togglePlay();
          else if (!seek) this.togglePlay();   // center tap → play/pause
          else { if (this.player.classList.contains('controls-visible')) this.showControls(); }
          lastTap = now; lastZone = zone;
        }
      });
    });
  }

  /* ====================================================
     MODALS
     ==================================================== */
  openModal(id, after) { this.el[id].classList.add('open'); this.el[id].setAttribute('aria-hidden', 'false'); after && setTimeout(after, 60); }
  closeModal(id) { const m = document.getElementById(id); m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); }

  /* ====================================================
     SHORTCUTS HELP GRID
     ==================================================== */
  buildShortcuts() {
    const data = [
      ['Play / Pause', ['Space', 'K']],
      ['Back 10s', ['←', 'J']],
      ['Forward 10s', ['→', 'L']],
      ['Volume up / down', ['↑', '↓']],
      ['Mute', ['M']],
      ['Fullscreen', ['F']],
      ['Theater mode', ['T']],
      ['Picture-in-Picture', ['I']],
      ['Capture frame', ['C']],
      ['Loop video', ['R']],
      ['Previous frame', [',']],
      ['Next frame', ['.']],
      ['Set A–B loop', ['[', ']']],
      ['Speed up / down', ['+', '−']],
      ['Jump to 0–90%', ['0', '…', '9']],
      ['Start / End', ['Home', 'End']],
      ['Toggle playlist', ['P']],
      ['Next / Prev track', ['⇧N', '⇧P']],
      ['Shortcuts', ['?']],
    ];
    this.el.scGrid.innerHTML = data.map(([label, keys]) =>
      `<div class="sc-item"><span>${label}</span><span class="sc-keys">${keys.map(k => `<span class="kbd">${k}</span>`).join('')}</span></div>`
    ).join('');
  }
}

/* ----------------------- boot ----------------------- */
window.addEventListener('DOMContentLoaded', () => { window.lumen = new Lumen(); });
