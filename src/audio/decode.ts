/**
 * Decoding does not need a live audio device or an effect graph. In particular,
 * do not create/resume AudioContext or start an offline render when a file opens.
 */
export function createDecodeContext() {
  return new OfflineAudioContext(1, 1, 44100);
}
export async function decodeLocalAudio(file: File): Promise<AudioBuffer> {
  const bytes = await file.arrayBuffer();
  return createDecodeContext().decodeAudioData(bytes);
}
