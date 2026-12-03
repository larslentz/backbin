const CHORDS = [
  [130.81, 164.81, 196, 246.94],
  [110, 130.81, 164.81, 196],
  [146.83, 174.61, 220, 261.63],
  [98, 123.47, 146.83, 196],
];

function chordTone(chord: number[], time: number, side: 'left' | 'right') {
  let signal = 0;
  const gain = 0.085 / chord.length;
  chord.forEach((frequency, index) => {
    const phase = 2 * Math.PI * frequency * time;
    const tone = Math.sin(phase) + 0.18 * Math.sin(phase * 2) + 0.05 * Math.sin(phase * 3);
    const pan = index / Math.max(1, chord.length - 1);
    const sideBalance = side === 'left'
      ? 0.82 + 0.18 * Math.cos(pan * Math.PI / 2)
      : 0.82 + 0.18 * Math.sin(pan * Math.PI / 2);
    signal += tone * gain * sideBalance;
  });
  return signal;
}

export function makeSampleSession(context: BaseAudioContext): AudioBuffer {
  const sectionLength = 6;
  const duration = sectionLength * CHORDS.length;
  const buffer = context.createBuffer(2, Math.round(context.sampleRate * duration), context.sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  for (let frame = 0; frame < buffer.length; frame++) {
    const time = frame / context.sampleRate;
    const section = Math.min(CHORDS.length - 1, Math.floor(time / sectionLength));
    const sectionTime = time - section * sectionLength;
    let leftSignal = chordTone(CHORDS[section], time, 'left');
    let rightSignal = chordTone(CHORDS[section], time, 'right');

    if (section < CHORDS.length - 1 && sectionTime >= sectionLength - 1.5) {
      const blend = (sectionTime - (sectionLength - 1.5)) / 1.5;
      const currentGain = Math.cos(blend * Math.PI / 2);
      const nextGain = Math.sin(blend * Math.PI / 2);
      leftSignal = leftSignal * currentGain + chordTone(CHORDS[section + 1], time, 'left') * nextGain;
      rightSignal = rightSignal * currentGain + chordTone(CHORDS[section + 1], time, 'right') * nextGain;
    }

    const fade = Math.min(1, time / 1.2, (duration - time) / 1.2);
    left[frame] = leftSignal * fade;
    right[frame] = rightSignal * fade;
  }

  return buffer;
}
