/** Local-only diagnostics. No audio, filenames, or device identifiers are stored. */
const KEY = 'backbin-last-operation';
const labels: Record<string,string> = {
  reading:'reading the selected file',
  decoding:'decoding audio',
  ready:'showing the loaded track',
  waveform:'rendering the optional processed waveform',
  playback:'starting or playing audio',
  export:'exporting audio',
};
export function recordOperation(stage: string) {
  try {sessionStorage.setItem(KEY, JSON.stringify({stage, mode:'load-only'}));} catch {}
}
export function completeOperation(stage: string) {
  try {
    const current = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    // A cancelled task must not overwrite a newer playback/export operation.
    if (current?.stage === stage) recordOperation('ready');
  } catch {}
}
export function takeRecoveryMessage(): string {
  try {
    const raw = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    if (!raw) return '';
    const {stage} = JSON.parse(raw);
    if (!labels[stage]) return '';
    const discarded = typeof document !== 'undefined' &&
      (document as Document & {wasDiscarded?:boolean}).wasDiscarded;
    return `${discarded ? 'Chrome discarded and reopened this tab' : 'Backbin reopened'} after ${labels[stage]}. Automatic processing is off: choosing a file only loads it. Audio is not retained across page reloads and has not been uploaded.`;
  } catch {return '';}
}
