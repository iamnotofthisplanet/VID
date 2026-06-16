<div align="center">

# 🎬 LUMEN

### The last video player you'll ever need.

A stunning, **dependency-free**, feature-rich HTML5 video player.
No frameworks. No build step. No npm install to *use* it.
Just open `index.html` and play anything.

</div>

---

## ✨ Why it's different

Most web video players are either ugly-but-functional or pretty-but-shallow.
LUMEN is **both gorgeous and deep** — a cinematic, glassmorphic interface backed
by a genuinely complete control set, all in ~3 files and zero runtime dependencies.

| | |
|---|---|
| 🎨 **Insane design** | Aurora-gradient identity, glassmorphism, animated ambient background, buttery micro-interactions, audio-reactive glow. |
| ⌨️ **Total control** | 25+ keyboard shortcuts, full touch gestures, draggable everything. |
| 🧠 **Smart** | Remembers your volume, speed & playback position. Resumes where you left off. |
| 📦 **Zero install** | One HTML, one CSS, one JS file. Works offline. Open and go. |

---

## 🚀 Getting started

**Option A — just open it**
```
Open index.html in any modern browser. Done.
```

**Option B — run a tiny local server** (recommended; unlocks every feature cleanly)
```bash
npm start          # uses `serve`, falls back to Python's http.server
# or
python3 -m http.server 8080   # then visit http://localhost:8080
```

Then **drag a video onto the window**, click **Open file**, paste a **URL**, or hit **Play a sample**.

---

## 🎛️ Features

### Playback & navigation
- Play / pause with animated center feedback
- Skip ±10s, previous / next track
- **Frame-by-frame** stepping (when paused)
- Variable speed (0.25×–4× presets + fine ±0.05 nudge)
- Jump to any 10% point with number keys
- Loop, and a precise **A–B loop** with a visual region on the timeline

### The timeline
- Smooth gradient progress with a buffered-range indicator
- **Live thumbnail scrubbing** — hover to preview frames + timecode
- Click or drag to seek; scroll wheel to nudge
- Chapter-marker support

### Audio
- Slide-out volume control, mute, scroll-to-adjust
- Optional **audio-reactive ambient glow** (Web Audio API)

### Picture & display
- Fit / Fill / Stretch modes
- Rotate, flip H/V, zoom
- Live **brightness · contrast · saturation · hue** filters
- One-click reset

### Subtitles
- Load **.vtt** or **.srt** files (parsed & rendered with custom styling)
- Adjustable subtitle size

### Library
- **Playlist** with thumbnails, durations, remove, and autoplay-next
- Shuffle + Repeat (off / all / one)
- Open a whole folder at once

### Modes & capture
- Fullscreen, **Theater mode**, **Picture-in-Picture**
- **Capture the current frame** to a PNG download

### Quality-of-life
- Auto-hiding controls + cursor
- Toast notifications for every action
- Remembers volume, speed, and per-file playback position
- Fully responsive + mobile touch gestures
- Respects `prefers-reduced-motion`

---

## ⌨️ Keyboard shortcuts

| Action | Keys | | Action | Keys |
|---|---|---|---|---|
| Play / Pause | `Space` `K` | | Capture frame | `C` |
| Back / Forward 10s | `←` `→` / `J` `L` | | Loop | `R` |
| Volume up / down | `↑` `↓` | | Prev / Next frame | `,` `.` |
| Mute | `M` | | A–B loop | `[` `]` |
| Fullscreen | `F` | | Speed up / down | `+` `−` |
| Theater mode | `T` | | Seek to 0–90% | `0`…`9` |
| Picture-in-Picture | `I` | | Start / End | `Home` `End` |
| Playlist | `P` | | Next / Prev track | `⇧N` `⇧P` |
| Shortcuts overlay | `?` | | Close menus / fullscreen | `Esc` |

> Press **`?`** any time inside the player to see this list.

---

## 🧪 Tests

A headless smoke test boots the whole app in jsdom and exercises every control,
keyboard shortcut, and the subtitle parsers:

```bash
npm install      # dev-only: pulls in jsdom
npm test
```

---

## 🏗️ Architecture

```
index.html   — semantic structure + inline SVG icons
styles.css   — design system (CSS custom properties), layout, animations
app.js       — the Lumen class: state, media wiring, controls, gestures, persistence
smoketest.js — jsdom-based interaction smoke test
```

No frameworks, no bundler, no external runtime dependencies. The entire player is
plain ES2020 in a single class, organized into clearly-commented sections
(loading, playback, seek, volume, subtitles, filters, playlist, keyboard, gestures).

## 🌐 Browser support

Works in all current versions of Chrome, Edge, Firefox, and Safari.
Picture-in-Picture, fullscreen, and the audio visualizer degrade gracefully where unsupported.

> **Note on remote URLs:** local files get every feature. For remote URLs, playback
> always works, but frame capture and the audio visualizer require the source to send
> CORS headers (a browser security rule, not a LUMEN limitation).

---

<div align="center">
Built with care. Drag, drop, and enjoy. 🎬
</div>
