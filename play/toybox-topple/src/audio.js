const recordings = {
  wood: ['impactWood_medium_000', 'impactWood_medium_001', 'impactWood_medium_003'],
  heavy: ['impactWood_heavy_000', 'impactWood_heavy_002', 'impactWood_heavy_004'],
  floor: ['impactPlank_medium_000', 'impactPlank_medium_002', 'impactPlank_medium_004'],
  stone: ['impactMetal_heavy_000', 'impactMetal_heavy_002'],
};

function cannonPop(context) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.round(rate * .22), rate);
  const samples = buffer.getChannelData(0);
  let phase = 0;
  let air = 0;
  let pressure = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const noise = Math.random() * 2 - 1;
    air += (noise - air) * .18;
    pressure += (noise - pressure) * .036;
    phase += 2 * Math.PI * (48 + 91 * Math.exp(-t / .024)) / rate;
    const punch = Math.sin(phase) * .63 * Math.exp(-t / .046);
    const snap = (noise * .26 + air * .58) * Math.exp(-t / .013);
    const body = pressure * 1.56 * Math.exp(-t / .058);
    samples[i] = Math.tanh((punch + snap + body) * 1.28) * Math.min(1, t / .0014) * Math.min(1, (.22 - t) / .024);
  }
  return { buffer, offset: 0, gain: 1 };
}

function backupKnock(context) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.round(rate * .12), rate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const click = (Math.random() - .5) * .53 * Math.exp(-t / .004);
    const wood = Math.sin(t * 2 * Math.PI * 188) * .44 * Math.exp(-t / .030)
      + Math.sin(t * 2 * Math.PI * 537) * .25 * Math.exp(-t / .012);
    samples[i] = (wood + click) * Math.min(1, t / .001);
  }
  return { buffer, offset: 0, gain: 1 };
}

async function loadBuffer(context, filename) {
  const response = await fetch(`assets/sfx/${filename}`);
  if (!response.ok) throw new Error(`Audio ${response.status}`);
  return context.decodeAudioData(await response.arrayBuffer());
}

async function loadRecording(context, name) {
  const buffer = await loadBuffer(context, `${name}.ogg`);
  const samples = buffer.getChannelData(0);
  let first = -1;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const amplitude = Math.abs(samples[i]);
    if (first < 0 && amplitude > .025) first = i;
    peak = Math.max(peak, amplitude);
  }
  const offset = Math.max(0, first / buffer.sampleRate - .005);
  const limit = name.startsWith('impactPlank') ? .29 : .28;
  return { buffer, offset, duration: Math.min(limit, buffer.duration - offset), gain: Math.min(2.2, .70 / (peak || 1)) };
}

export class ToyAudio {
  constructor() {
    this.enabled = true;
    this.samples = new Map(Object.keys(recordings).map((kind) => [kind, []]));
    this.recentImpacts = [];
  }

  unlock() {
    if (!this.enabled) return;
    try {
      if (!this.context) {
        const context = new AudioContext();
        this.context = context;
        this.master = context.createGain();
        this.master.gain.value = .88;
        const limiter = context.createDynamicsCompressor();
        limiter.threshold.value = -16;
        limiter.ratio.value = 3.2;
        limiter.attack.value = .005;
        limiter.release.value = .16;
        this.master.connect(limiter).connect(context.destination);
        this.pop = cannonPop(context);
        this.backup = backupKnock(context);
        for (const [kind, names] of Object.entries(recordings)) {
          for (const name of names) void loadRecording(context, name)
            .then((clip) => this.samples.get(kind).push(clip)).catch(() => {});
        }
      }
      if (!this.victoryCue) {
        this.victoryCue = loadBuffer(this.context, 'royal-fanfare-orchestral.wav')
          .then((buffer) => ({ buffer, offset: 0, gain: 1 }))
          .catch(() => { this.victoryCue = null; });
      }
      if (this.context.state === 'suspended') void this.context.resume().catch(() => {});
    } catch { /* Audio is optional. */ }
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (this.master) this.master.gain.setTargetAtTime(enabled ? .88 : 0, this.context.currentTime, .014);
    if (!enabled) this.stopVictory();
  }

  stopVictory() {
    this.victory?.source?.stop();
    this.victory = null;
  }

  play(clip, volume, rate, pan) {
    if (!this.enabled || !clip) return;
    const context = this.context;
    const source = context.createBufferSource();
    const gain = context.createGain();
    const stereo = context.createStereoPanner();
    const start = context.currentTime;
    source.buffer = clip.buffer;
    source.playbackRate.value = rate;
    const level = clip.gain * volume;
    gain.gain.value = level;
    stereo.pan.value = pan;
    source.connect(gain).connect(stereo).connect(this.master);
    if (clip.duration) {
      const end = start + clip.duration / rate;
      gain.gain.setValueAtTime(level, Math.max(start, end - .021));
      gain.gain.linearRampToValueAtTime(0, end);
      source.start(start, clip.offset, clip.duration);
    } else {
      source.start(start, clip.offset);
    }
    return source;
  }

  fire() { this.play(this.pop, .79, .96 + Math.random() * .09, -.033); }

  impact(kind, strength, point) {
    const context = this.context;
    if (!this.enabled || context?.state !== 'running') return;
    const time = context.currentTime;
    this.recentImpacts = this.recentImpacts.filter((recent) => time - recent < .085);
    if (this.recentImpacts.length >= 5 && strength < 9) return;
    this.recentImpacts.push(time);
    const group = kind === 'land' || kind === 'floor' || kind === 'wall' ? 'floor' : kind === 'stone' ? 'stone' : strength > 3.2 ? 'heavy' : 'wood';
    const choices = this.samples.get(group);
    const clip = choices[Math.floor(Math.random() * choices.length)] ?? this.backup;
    const rate = (group === 'floor' ? .83 : group === 'stone' ? .96 : .97) + (Math.random() - .5) * .20;
    const gain = Math.min(.51, .064 + Math.sqrt(strength) * (kind === 'land' ? .112 : .123));
    const pan = Math.max(-.55, Math.min(.55, (point?.x ?? 0) * .081));
    this.play(clip, gain, rate, pan);
  }

  finish(won) {
    const context = this.context;
    if (!this.enabled || context?.state !== 'running') return;
    if (won) {
      this.stopVictory();
      const playback = {};
      this.victory = playback;
      void this.victoryCue?.then((clip) => {
        if (this.victory !== playback || !clip) return;
        playback.source = this.play(clip, .72, 1, 0);
        playback.source.onended = () => {
          if (this.victory === playback) this.victory = null;
        };
      });
      return;
    }
    const notes = [392, 329.63, 261.63];
    const start = context.currentTime;
    notes.forEach((hz, i) => {
      const tone = context.createOscillator();
      const gain = context.createGain();
      const time = start + i * .114;
      tone.type = 'sine';
      tone.frequency.value = hz;
      gain.gain.setValueAtTime(.001, time);
      gain.gain.exponentialRampToValueAtTime(.075, time + .027);
      gain.gain.exponentialRampToValueAtTime(.001, time + .40);
      tone.connect(gain).connect(this.master);
      tone.start(time);
      tone.stop(time + .41);
    });
  }
}
