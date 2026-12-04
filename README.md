# Backbin
**Make new sound old.**

A client-only React + Vite audio-aging PWA. No login, network audio processing, paid APIs, or audio uploads. User files stay in memory and are discarded when the tab closes. Saved presets are stored locally; audio is never put in localStorage or the service-worker cache.

## Use
Choose or drop WAV, MP3, FLAC, AIFF, M4A, or OGG (up to 15 minutes, 350 MB). Browser `decodeAudioData` support varies: AIFF and some FLAC/M4A variants may need conversion to WAV first. Metadata shows the **decoded** sample rate: Web Audio resamples to the audio context's 44.1 kHz working rate. The demo is a locally synthesized, original 16-second musical loop.

Choose a preset, move Age, then expand Advanced for each module's controls and independent bypass. Opening a file only decodes it and draws the original waveform: it does **not** activate an audio device, create worklets, or start offline rendering. Press Play for real-time effects. Use **Render Backbin waveform** to request the optional processed drawing; it pauses playback. Editing settings marks an existing drawing stale instead of starting another automatic render. Neither export nor Loudness match requires rendering the drawing first.

Space plays/pauses; A switches Original/Backbin. Shortcuts do not fire in editable controls. Click either waveform to seek, or enable Loop. The noise-sample picker accepts a local sample under 60 seconds / 30 MB.

Export downloads 24-bit PCM WAV or 320 kbps MP3. Exports always contain the Backbin effect chain, independent of the A/B listening selection. Loudness match continuously compares stereo RMS energy during playback and smoothly adapts as effects change, without offline rendering. It is a **monitoring** adjustment (not LUFS mastering); its gain is limited to approximately ±12 dB for safety. Silence and needle lead-in/out do not drive normalization. Turning it off smoothly restores unity gain. Exports are unchanged. The output limiter also protects monitoring.

## Architecture
- `src/audio/settings.ts`: typed settings, bounded import validation, era defaults, JSON presets, control metadata.
- `src/audio/decode.ts`: decode-only context with no live audio device or rendering.
- `src/audio/recovery.ts`: local operation marker, allowing the next page load to show which step was interrupted. Stores no audio, filenames, or identifiers; sends no diagnostics anywhere.
- `src/audio/modules/`: independent module adapters. Each has `input`, `output`, `params`, `bypass`, `serialize()`, `deserialize()`, `update()` and `dispose()`.
- `src/audio/record-worklets.js`: audio-thread processors registered separately for width, saturation, motion, surface, hum and tape.
- `src/audio/engine.ts`: constructs the same audio graph for real-time AudioContext playback and OfflineAudioContext rendering. Native filters, compressor and convolver complement worklet DSP.
- `src/audio/export.ts`: interleaved signed 24-bit WAV writer and a dynamically loaded local LAME MP3 encoder. No remote encoding.
- `src/audio/waveform.ts`: bounded, abortable six-second offline windows reduced to a 900-peak overview and measured RMS.
- `src/hooks/useBackbin.ts`: transport, UI state, local preset persistence, serial debounced waveform rendering and export progress.
- `src/pages/workshop.tsx`, `src/components/backbin-ui.tsx`: responsive interface and canvas waveform views.

Signal order: input → width → saturation/wear → wow/flutter/warp → EQ → glue compression → pre-echo → surface noise → hum/rumble → tape/dropouts → room → intro timing adapter → output protection. Pre-echo uses a synchronized look-ahead copy of the original recording, band-limited and added at the ghost stage. It is an approximation of groove bleed, not a physical disc simulation.

### Modules and parameters
All percentage-like effect amounts are scaled by Age. Filter frequencies interpolate from full-bandwidth values. Mono selection remains a deliberate format choice. Frequency/rate/time controls retain their physical units; Age scales depth, not rate.

| Module | Parameters |
|---|---|
| Era / format | 1930s–40s shellac, 1950s–1990s; Normal Speed at 16⅔, 33⅓, 45 or 78 RPM; mono/stereo. Era changes EQ, width, noise defaults. |
| Width | 0–100% width; 40–400 Hz bass-to-mono; mono sum |
| Saturation | Drive, track-progress-dependent inner-groove wear |
| Motion | Wow depth and 0.1–5.9 Hz rate; flutter depth and 6–100 Hz rate; random slow drift; once-per-RPM pitch and level warp |
| EQ | HP 40–250 Hz; LP 4–16 kHz; shelf tilt −3…+3 dB; 1.8 kHz presence 0–6 dB |
| Compression | One-knob pressing glue |
| Ghost | Faint upcoming original audio; 0–20% level, 0.05–1.8 s look-ahead |
| Surface | Dust, Poisson click density, three click shapes, pop amplitude, scratch frequency 0–30 events/min, independent scratch level 0–100%, noise color, optional looping uploaded noise |
| Hum | 50/60 Hz fundamental plus harmonics; low-frequency rumble |
| Tape | Random short level/tone dips, hiss, cassette bandwidth loss |
| Room | Seeded stereo small-room impulse, 0–40% mix, 0.1–5 s decay; off by default |
| Ducking | Optional envelope-based surface-noise reduction beneath music; controlled by the section power button and off by default |
| Intro/outro | 0–3 s needle lead-in, 0–5 s lead-out noise, optional final two-second spindown |
| Record Speed | Optional 16⅔, 33⅓, 45 or 78 RPM playback relative to Normal Speed; changes pitch and duration and applies to playback and export; off by default |

Bypass uses a short gain crossfade. Motion is a linearly interpolated fractional delay with a 14 ms baseline. Room size, ghost look-ahead, intro/lead-out timing, and Record Speed changes rebuild playback at the current position. Record Speed multiplies the source rate by selected Record Speed divided by Normal Speed, and RPM-synced effects follow the selected playback RPM. Lead-in, lead-out, and spindown are audible in playback and included in export. The Backbin waveform is a visual summary of track-time audio only; press Play to audition turntable effects. The last source material during a spindown intentionally slows and fades into the lead-out rather than extending track length.

### Randomness
Xorshift32 streams are independently salted per worklet. Room impulse randomness is also seeded. A locked seed survives preset changes. Unlock to re-roll or get a fresh seed for each export. Given the same buffer, settings, noise sample, sample rate and browser implementation, repeated exports reproduce the same events. Web Audio filter/compressor/convolver results are not guaranteed bit-identical across browser engines. Seeking starts a new local random sequence and motion phase, so a preview started mid-track is not sample-identical to that point in a full offline export.

### Waveforms and progress
Original is drawn directly from the decoded buffer. The Backbin overview is measured from full-rate offline renders in six-second windows and retains **only 900 peaks plus RMS**, not a second full song. Each window includes short effect warm-up and pre-echo look-ahead. Random sequences and effect state restart per window, so this is a visual overview, not a sample-identical export. Waveform rendering is sequential, yields between windows, and cancels when settings or files change. Export waits for any current window to finish before starting its full-quality render. A/B loudness matching uses measured RMS, not the drawing's peaks.

Decoded tracks and full-quality exports still require RAM, but simply loading a track no longer allocates or retains an entire second processed recording. Export progress uses OfflineAudioContext suspend/resume at known audio positions, then MP3 block-encoding progress. WAV packing is one main-thread pass. Keep the tab open until download.

The waveform drawing is on demand on all devices. This isolates native AudioWorklet / OfflineAudioContext processing from file loading, because a native mobile renderer termination cannot be caught by a JavaScript error handler. The local recovery banner identifies the last recorded operation after a page reopens; it does not claim to establish why the browser reopened it.

Run the loading/recovery and bounded-memory waveform regression checks from the repository root: `pnpm test`.

### Presets
Six factory presets are JSON-compatible objects. Save/rename/delete presets locally or import/export a JSON bundle with `{ app: "Backbin", version: 1, presets: [...] }`. Each preset contains `{ id, name, settings }`. Imports rebuild settings from bounded known controls and generate fresh local IDs.

All factory presets start with Ducking off and Small room bypassed. Older custom or imported presets without the separate Ducking module default to Ducking off and Small room bypassed; their former Surface Noise ducking value is ignored.

Scratch frequency is stored and interpreted as events per minute, including existing custom presets; old numeric values are not converted from seconds. The slider supports 0–30 events/min in 0.1 steps so existing fractional values remain usable. Suggested ranges: 0 off, 1–2 rare, 3–6 occasional, 8–15 frequent, 20–30 heavy. Factory scratch rates are Shellac 24/min, Thrift-Store LP 12/min, Warped Library Record 8/min, Dusty Jazz 5/min, Cassette Dub 3/min, and Mint 0/min. Event spacing is randomized; Age changes scratch level, not its average rate.

Scratch level adjusts scratch amplitude independently of frequency, crackle, and pop level. Its default of 25% preserves the previous scratch amplitude; 0% mutes scratches and 100% gives four times that amplitude (about +12 dB before optional ducking, Age, and output protection). Older presets without this control receive the 25% default. Raising the level does not reroll or move scratch events.

Clustering (0–100%) groups random scratch arrivals into short clumps separated by longer quiet gaps. At 0%, arrivals remain independently random, exactly as before. Higher values use a seeded, self-exciting arrival process with a 0.4-second decay and a branching ratio up to 0.75; the background rate is reduced to retain Scratch frequency as the long-run average, not to add extra scratches overall. Short clips can vary substantially. This does not affect Deep Scratch, crackle/pop density, or volume. Old presets default to 0%. Playback and export use the same process.

Deep Scratch adds a persistent 75 ms damaged-groove scrape once per revolution, from the source's beginning to its end, with no repeat limit or fading between turns. Timing follows the selected RPM (60/RPM seconds), including live RPM changes: about 1.80 s at 33⅓, 1.33 s at 45, and 0.77 s at 78. Its separate Deep Scratch level slider (0–100%, default 50%) controls volume independently of Scratch level, Scratch frequency, and Clustering; it works even with random scratches at zero. Age and optional Ducking still apply. Deep Scratch defaults off; saved presets with it enabled keep it enabled and gain the default level if missing. The former fading-repeat option is removed and ignored on import. Playback and export share this processing, and seeking preserves the mark's groove position.

## Add a module
1. Add a descriptor and defaults in `settings.ts`. Advanced controls are generated from its metadata.
2. Create `src/audio/modules/your-module.ts` extending `DSPModule` (native nodes) or `WorkletModule` (audio-thread DSP).
3. Route your processed signal into `this.wet`. The base class handles dry/wet bypass, serialization and disposal. Register any extra nodes in `this.nodes`.
4. For a worklet, add a processor registration and a unique seed salt. Avoid allocations in the per-sample loop. Use the settings snapshot for parameters; use `update()` to receive edits.
5. Insert the module in the graph in `engine.ts`. Use `context.sampleRate`, not a hard-coded DSP rate.
6. Confirm finite output, parameter extremes, bypass, Age=0, mono/stereo, same-seed reproducibility and offline/real-time behavior before shipping.

## Development and PWA
Install Node.js 22 and pnpm 10, then run `pnpm install --frozen-lockfile`, `pnpm dev`. Run `pnpm typecheck` and `pnpm test` before committing. `pnpm build` creates `dist/`; `pnpm preview` serves it locally. To test the GitHub project path, run `BASE_PATH=/backbin/ pnpm build` and visit `/backbin/` in the preview server.

Production builds use `vite-plugin-pwa` to generate the manifest and service worker, precaching the app, fonts, icons, audio worklet, and dynamically loaded MP3 encoder. Offline support is for the **production build**, not Vite's hot-reload server. Open the published HTTPS site online once, let the service worker finish installation, then reopen offline. Offline processing still requires selecting your audio file each session. Installation UI depends on the browser. There is no network runtime audio dependency.

No optional chain reordering is implemented.

MP3 encoding uses `@breezystack/lamejs` (LGPL-3.0); retain its license notices when distributing. Review license obligations if redistributing a modified encoder.

## GitHub Pages

In repository Settings → Pages, select **GitHub Actions** as the build source. Every push to `main` automatically runs checks, builds, and publishes to GitHub Pages. Publishing only runs after the build and checks succeed; no manual workflow run is needed. The workflow derives its base path from the repository name, including its manifest, service worker, fonts, worklets, and MP3 encoder. No server, API key, or repository secret is required.

For updates in this imported repository: edit and test in Replit, then push to `main`. GitHub Actions automatically publishes the update. The original Replit workspace's export script is not needed when editing this repository directly.
