import type { FireworkType } from './fireworks';

const sounds = {
  peony: { duration: .28, start: 2000, end: 190, tail: .18 },
  ring: { duration: .17, start: 3400, end: 410, tail: .08 },
  double: { duration: .33, start: 1850, end: 150, tail: .32 },
  willow: { duration: .42, start: 2500, end: 520, tail: .42 },
  palm: { duration: .31, start: 1200, end: 120, tail: .13 },
  chrysanthemum: { duration: .25, start: 4300, end: 350, tail: .27 },
} satisfies Record<FireworkType, { duration: number; start: number; end: number; tail: number }>;

export function fireworkSound(context: AudioContext, type: FireworkType = 'peony') {
  if (context.state !== 'running') return;
  const at = context.currentTime;
  const { duration, start, end, tail } = sounds[type];
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let index = 0; index < samples.length; index++) {
    const progress = index / samples.length;
    const attack = Math.exp(-progress * 24);
    const crackle = Math.random() < .08 ? tail * Math.exp(-progress * 4) : 0;
    samples[index] = (Math.random() * 2 - 1) * (attack + crackle);
  }
  const noise = context.createBufferSource();
  noise.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(start, at);
  filter.frequency.exponentialRampToValueAtTime(end, at + duration);
  const gain = context.createGain();
  // Leave headroom when several shells explode on the same animation frame.
  gain.gain.value = .12;
  noise.connect(filter).connect(gain).connect(context.destination);
  noise.start(at);
}
