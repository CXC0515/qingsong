export function fireworkSound(context: AudioContext) {
  if (context.state !== 'running') return;
  const at = context.currentTime;
  const duration = .24;
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let index = 0; index < samples.length; index++) {
    samples[index] = (Math.random() * 2 - 1) * Math.exp(-index / samples.length * 7);
  }
  const noise = context.createBufferSource();
  noise.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2200, at);
  filter.frequency.exponentialRampToValueAtTime(240, at + duration);
  const gain = context.createGain();
  gain.gain.value = .28;
  noise.connect(filter).connect(gain).connect(context.destination);
  noise.start(at);
}
