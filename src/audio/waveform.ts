import {createGraph} from './engine';
import {playbackRate} from './settings';
import type {Settings} from './settings';

/** A drawing/level summary, not another full-length PCM recording. */
export interface WaveformOverview {
  peaks: Float32Array;
  rms: number;
}

export const WAVEFORM_CHUNK_SECONDS = 6;
const PEAK_COUNT = 900;
const yieldToBrowser = () => new Promise<void>(resolve => setTimeout(resolve, 0));

/**
 * Render one small, full-rate window at a time. Retain only 900 peaks and an
 * energy measurement. Never allocate an OfflineAudioContext for the whole song.
 * Warm-up and look-ahead keep filter/reverb edges and pre-echo out of the drawing.
 */
export async function renderWaveform(
  buffer: AudioBuffer,
  settings: Settings,
  noise: AudioBuffer | null,
  signal: AbortSignal,
): Promise<WaveformOverview> {
  const peaks = new Float32Array(PEAK_COUNT);
  let sum = 0, count = 0;
  const rate = buffer.sampleRate;
  const chunkFrames = Math.ceil(WAVEFORM_CHUNK_SECONDS * rate);
  const snapshot = structuredClone(settings);
  const speed = playbackRate(snapshot);
  // Lead-in/out are transport time outside the track-time waveform.
  snapshot.modules.intro.bypass = true;
  const warmupFrames = Math.ceil(Math.max(.1, settings.modules.room.params.size) * rate);
  const lookaheadFrames = Math.ceil(settings.modules.ghost.params.time * rate);
  for (let first = 0; first < buffer.length; first += chunkFrames) {
    signal.throwIfAborted();
    const end = Math.min(buffer.length, first + chunkFrames);
    const from = Math.max(0, first - warmupFrames);
    const to = Math.min(buffer.length, end + lookaheadFrames);
    const context = new OfflineAudioContext(2, Math.ceil((end-from)/speed), rate);
    const window = context.createBuffer(Math.min(2, buffer.numberOfChannels), to - from, rate);
    // copyFromChannel avoids reacquiring a playing source's entire channel data.
    for (let ch = 0; ch < window.numberOfChannels; ch++) {
      buffer.copyFromChannel(window.getChannelData(ch), ch, from);
    }
    const graph = await createGraph(context, window, snapshot, 0, noise, true, {
      timelineOffset: from / rate,
      trackDuration: buffer.duration,
    });
    try {
      signal.throwIfAborted();
      const rendered = await context.startRendering();
      signal.throwIfAborted();
      for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
        const data = rendered.getChannelData(ch);
        for (let i = 0; i < data.length; i++) {
          const sourceFrame = from + i * speed;
          if (sourceFrame < first) continue;
          if (sourceFrame >= end) break;
          const x = data[i];
          const bucket = Math.min(PEAK_COUNT - 1, Math.floor(sourceFrame / buffer.length * PEAK_COUNT));
          peaks[bucket] = Math.max(peaks[bucket], Math.abs(x));
          sum += x * x;
          count++;
        }
      }
    } finally {
      graph.dispose();
    }
    // Yield before allocating the next window; replacement/edit/export may cancel.
    await yieldToBrowser();
  }
  return {peaks, rms: Math.sqrt(sum / Math.max(1, count))};
}
