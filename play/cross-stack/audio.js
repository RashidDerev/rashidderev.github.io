// Meta Piano recordings, CC0. Source and license: assets/audio/meta-piano/.
const PIANO_SAMPLES = [
  ['C4', 60], ['C5', 72], ['C3', 48], ['A3', 57], ['Ds4', 63],
  ['Fs4', 66], ['A4', 69], ['Ds3', 51], ['Fs3', 54], ['Ds5', 75],
  ['Fs5', 78], ['A5', 81], ['C6', 84], ['Ds6', 87],
];

// These local assets are PCM16 WAV, so loading does not depend on the
// browser/WebView supporting the codec inside the original Ogg container.
function readPianoRecording(context, bytes) {
  const data = new DataView(bytes);
  const tag = offset => String.fromCharCode(...new Uint8Array(bytes, offset, 4));
  if (data.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') {
    throw new Error('Invalid piano WAV header');
  }
  let format, channels, sampleRate, bits, blockSize, pcmOffset, pcmBytes;
  for (let offset = 12; offset + 8 <= data.byteLength;) {
    const size = data.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + size > data.byteLength) throw new Error('Incomplete piano WAV');
    const id = tag(offset);
    if (id === 'fmt ' && size >= 16) {
      format = data.getUint16(start, true);
      channels = data.getUint16(start + 2, true);
      sampleRate = data.getUint32(start + 4, true);
      blockSize = data.getUint16(start + 12, true);
      bits = data.getUint16(start + 14, true);
    } else if (id === 'data') {
      pcmOffset = start;
      pcmBytes = size;
    }
    offset = start + size + (size & 1);
  }
  if (format !== 1 || bits !== 16 || ![1, 2].includes(channels) ||
      blockSize !== channels * 2 || sampleRate < 8000 || sampleRate > 96000 ||
      !pcmBytes || pcmBytes % blockSize) {
    throw new Error('Unsupported piano PCM format');
  }
  const frames = pcmBytes / blockSize;
  const buffer = context.createBuffer(channels, frames, sampleRate);
  for (let channel = 0; channel < channels; channel++) {
    const output = buffer.getChannelData(channel);
    for (let i = 0; i < frames; i++) {
      output[i] = data.getInt16(pcmOffset + i * blockSize + channel * 2, true) / 32768;
    }
  }
  return buffer;
}

export function createGameAudio(button, { enabled: initiallyEnabled = true, onEnabledChange = () => {} } = {}) {
  let context, master, input;
  let primedContext = null;
  let bankLoading = true;
  let bankStarted = false;
  let enabled = initiallyEnabled;
  let paused = false;
  let hoverId = null;
  let lastHoverAt = -Infinity;
  const voices = new Map();
  const samples = [];
  const pendingNotes = [];

  async function preloadSamples() {
    if (bankStarted) return;
    if (!initialize()) { bankLoading = false; updateButton(); return; }
    bankStarted = true;
    bankLoading = true;
    const decoder = context;
    const failures = [];
    await Promise.allSettled(PIANO_SAMPLES.flatMap(([name, midi]) => [2, 3].map(async layer => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const file = `INSPiano_Vel0${layer}_${name}_01.wav`;
      try {
        const response = await fetch(new URL(`./assets/audio/meta-piano/${file}`, import.meta.url), { signal: controller.signal });
        if (!response.ok) throw new Error(`Piano sample unavailable (${response.status})`);
        const buffer = readPianoRecording(decoder, await response.arrayBuffer());
        samples.push({ midi, layer, buffer });
        // Any decoded recording is usable immediately; a slow last request
        // cannot hold the entire instrument silent after the first gesture.
        if (samples.length === 1) hoverId = null;
        updateButton();
        flushPendingNotes();
      } catch (error) { failures.push({ file, error: String(error) }); }
      finally { clearTimeout(timeout); }
    })));
    bankLoading = false;
    if (failures.length) console.warn('Cross & Stack: piano recordings could not be loaded.', failures);
    // A temporary loading failure can recover on the next ordinary gesture.
    if (!samples.length) bankStarted = false;
    updateButton();
  }

  function initialize() {
    if (context && context.state !== 'closed') return true;
    const AudioContextType = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextType) { button.disabled = true; return false; }
    try { context = new AudioContextType(); }
    catch { button.disabled = true; return false; }
    button.disabled = false;
    input = context.createBiquadFilter();
    input.type = 'lowpass';
    input.frequency.value = 5100;
    const warmth = context.createBiquadFilter();
    warmth.type = 'lowshelf';
    warmth.frequency.value = 190;
    warmth.gain.value = 1.5;
    master = context.createGain();
    master.gain.value = enabled && !paused ? .60 : 0;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -15;
    limiter.knee.value = 24;
    limiter.ratio.value = 2.5;
    limiter.attack.value = .012;
    limiter.release.value = .32;
    input.connect(warmth);
    warmth.connect(master);
    master.connect(limiter);
    limiter.connect(context.destination);
    // A diffuse room tail, rather than repeated notes from a delay.
    const room = context.createConvolver();
    const roomGain = context.createGain();
    const roomLowCut = context.createBiquadFilter();
    roomLowCut.type = 'highpass'; roomLowCut.frequency.value = 280;
    const impulse = context.createBuffer(2, Math.floor(context.sampleRate * 1.65), context.sampleRate);
    let state = 78317;
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < data.length; i++) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        const t = i / data.length;
        data[i] = (state / 2147483648 - 1) * (1 - t) * Math.exp(-t * 6.0);
      }
    }
    room.buffer = impulse;
    roomGain.gain.value = .18;
    input.connect(roomLowCut); roomLowCut.connect(room); room.connect(roomGain); roomGain.connect(master);
    context.addEventListener('statechange', () => {
      updateButton();
      if (context.state === 'running') {
        applyMasterGain();
        hoverId = null;
        flushPendingNotes();
      }
    });
    return true;
  }

  function noteFor(lane) {
    const notes = { blue: [48, 52, 55, 57, 60], green: [52, 55, 60, 62, 64], gold: [55, 60, 64, 67, 69], red: [50, 55, 57, 60, 64], violet: [57, 60, 64, 67, 69] };
    const octave = lane.side === 'north' || lane.side === 'east' ? 12 : 0;
    return (notes[lane.color] ?? notes.blue)[lane.index] + octave;
  }

  function piano(note, offset, duration, velocity, pan = 0, canQueue = true) {
    if (!enabled || paused || document.hidden) return false;
    if (context?.state !== 'running' || !samples.length) {
      if (canQueue) {
        if (pendingNotes.length >= 20) pendingNotes.shift();
        pendingNotes.push({ note, offset, duration, velocity, pan, at: performance.now() });
      }
      return false;
    }
    if (voices.size >= 24) {
      const [oldest, oldGain] = voices.entries().next().value;
      oldGain.gain.cancelScheduledValues(context.currentTime);
      oldGain.gain.setTargetAtTime(.0001, context.currentTime, .012);
      try { oldest.stop(context.currentTime + .06); } catch { /* Already ended. */ }
      voices.delete(oldest);
    }
    const desiredLayer = velocity > .23 ? 3 : 2;
    const distance = item => Math.abs(item.midi - note) * 10 + Math.abs(item.layer - desiredLayer);
    const sample = samples.reduce((best, item) => distance(item) < distance(best) ? item : best);
    const at = context.currentTime + offset;
    const source = context.createBufferSource();
    source.buffer = sample.buffer;
    source.playbackRate.value = 2 ** ((note - sample.midi) / 12);
    const length = Math.min(duration, Math.max(.08, sample.buffer.duration / source.playbackRate.value - .02));
    const gain = context.createGain();
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 2400 + velocity * 6500;
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.exponentialRampToValueAtTime(velocity, at + .009);
    gain.gain.linearRampToValueAtTime(velocity * .92, at + length * .56);
    gain.gain.exponentialRampToValueAtTime(.0001, at + length);
    source.connect(filter); filter.connect(gain); gain.connect(panner); panner.connect(input);
    voices.set(source, gain);
    source.onended = () => {
      voices.delete(source);
      source.disconnect(); filter.disconnect(); gain.disconnect(); panner.disconnect();
    };
    source.start(at);
    source.stop(at + length + .03);
    return true;
  }

  function flushPendingNotes() {
    if (!enabled || document.hidden || context?.state !== 'running' || !samples.length) return;
    for (const item of pendingNotes.splice(0)) {
      if (performance.now() - item.at <= 650) piano(item.note, item.offset, item.duration, item.velocity, item.pan, false);
    }
  }

  function stopVoices() {
    for (const [voice, gain] of voices) {
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.setTargetAtTime(.0001, context.currentTime, .012);
      try { voice.stop(context.currentTime + .05); } catch { /* Already finished. */ }
    }
    voices.clear();
    pendingNotes.length = 0;
    hoverId = null;
  }

  function updateButton() {
    button.setAttribute('aria-pressed', String(enabled));
    button.setAttribute('aria-label', enabled ? 'Mute sound' : 'Enable sound');
    const playable = context?.state === 'running' && samples.length > 0;
    button.dataset.audioState = enabled ? playable ? 'ready' : 'waiting' : 'muted';
    button.title = !enabled ? 'Enable sound' : !samples.length ? bankLoading ? 'Sound on · loading piano' : 'Piano audio unavailable' :
      context?.state !== 'running' ? 'Sound on · click anywhere to start' : 'Mute sound';
  }

  function applyMasterGain() {
    if (!context || context.state === 'closed') return;
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setTargetAtTime(enabled && !paused && !document.hidden ? .60 : 0, context.currentTime, .025);
  }

  function resumeAudio(fromGesture = false) {
    if (!enabled || paused || document.hidden || !initialize()) return;
    const audioContext = context;
    // Some engines report "running" before their output route has been opened
    // by a source started inside a gesture. Prime that route once, even then.
    if (fromGesture && (primedContext !== audioContext || audioContext.state !== 'running')) {
      const prime = audioContext.createBufferSource();
      prime.buffer = audioContext.createBuffer(1, 1, audioContext.sampleRate);
      prime.connect(audioContext.destination);
      prime.onended = () => prime.disconnect();
      prime.start();
      primedContext = audioContext;
    }
    if (audioContext.state === 'running') {
      applyMasterGain();
      if (!bankStarted) void preloadSamples();
      flushPendingNotes();
      return;
    }
    // resume() must happen synchronously in the input handler, without awaiting
    // downloads/decoding. A silent source also opens the output on stricter engines.
    audioContext.resume().then(() => {
      if (context !== audioContext) return;
      applyMasterGain();
      updateButton();
      flushPendingNotes();
    }).catch(() => { updateButton(); });
    if (!bankStarted) void preloadSamples();
  }

  function unlock(event) {
    if (event.isTrusted === false || button.contains(event.target)) return;
    // Do not block a trusted retry behind a pending autoplay resume() promise.
    resumeAudio(true);
  }
  for (const eventName of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchend', 'keydown', 'keyup']) {
    document.addEventListener(eventName, unlock, { capture: true });
  }
  button.addEventListener('click', () => {
    enabled = !enabled;
    updateButton();
    onEnabledChange(enabled);
    if (enabled) resumeAudio(true);
    else { stopVoices(); applyMasterGain(); }
    hoverId = null;
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopVoices(); applyMasterGain(); }
    else resumeAudio();
  });
  window.addEventListener('pageshow', () => resumeAudio());
  window.addEventListener('focus', () => resumeAudio());

  updateButton();
  void preloadSamples();
  // Existing autoplay permission can make hover notes work immediately. When
  // permission is blocked, the ordinary first game click resumes this same context.
  resumeAudio();

  return {
    get enabled() { return enabled; },
    setPaused(value) {
      if (paused === Boolean(value)) return;
      paused = Boolean(value);
      if (paused) stopVoices();
      applyMasterGain();
      if (!paused) resumeAudio();
    },
    hover(lane) {
      const id = lane ? `${lane.id}-${lane.color}` : null;
      if (id === hoverId) return;
      if (!lane || !enabled) { hoverId = id; return; }
      if (!samples.length || context?.state !== 'running' || document.hidden) return;
      if (performance.now() - lastHoverAt < 185) return;
      const note = noteFor(lane);
      const pan = (lane.index - ((lane.count ?? 3) - 1) / 2) * .13;
      if (!piano(note, 0, 2.15, .22, pan, false)) return;
      hoverId = id;
      lastHoverAt = performance.now();
      if (note >= 60) piano(note - 12, .012, 1.65, .045, pan * .5);
      piano(note + (note > 76 ? 7 : 12), .11, 1.8, .063, -pan * .5);
    },
    launch(lane) {
      hoverId = null;
      const laneNote = noteFor(lane);
      const note = laneNote >= 72 ? laneNote - 12 : laneNote;
      piano(note, 0, 1.85, .20, (lane.index - ((lane.count ?? 3) - 1) / 2) * .12);
      piano(note + 7, .035, 1.50, .065);
    },
    merge(lane, count) {
      const laneNote = noteFor(lane);
      const note = laneNote >= 72 ? laneNote - 12 : laneNote;
      const intervals = [0, 4, 7];
      const notes = Math.min(3, Math.max(2, count));
      for (let i = 0; i < notes; i++) {
        piano(note + intervals[i], i * .055, 2.60 + i * .12, .25 / (1 + i * .32), (i - 1) * .12);
      }
    },
    match(matches, chain) {
      const root = { blue: 48, green: 52, gold: 55, red: 50, violet: 57, wild: 60 }[matches[0].color];
      const note = root + Math.min(2, chain - 1) * 2;
      [0, 7, 12, 16].forEach((interval, index) => {
        piano(note + interval, index * .065, 3.20 - index * .15, .28 / (1 + index * .30), (index - 1.5) * .10);
      });
    },
    levelUp() {
      [60, 64, 67, 72, 76].forEach((note, index) => piano(note, index * .065, 2.4, .14 / (1 + index * .20), (index - 2) * .06));
    },
    reset: stopVoices,
  };
}
