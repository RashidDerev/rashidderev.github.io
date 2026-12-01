const tau = 2 * Math.PI;

function smoothstep(from, to, value) {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

// Band-pass filters colour one shared friction noise across the whole pull.
function bandPass(sampleRate, q) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (input, frequency) => {
    const angle = tau * Math.min(frequency / sampleRate, .44);
    const alpha = Math.sin(angle) / (2 * q);
    const value = (alpha * (input - x2) + 2 * Math.cos(angle) * y1 - (1 - alpha) * y2) / (1 + alpha);
    x2 = x1; x1 = input;
    y2 = y1; y1 = value;
    return value;
  };
}

export function createDrawSound(context) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.round(rate * .462), rate);
  const samples = buffer.getChannelData(0);
  const wood = bandPass(rate, .75), steel = bandPass(rate, 1.08), edge = bandPass(rate, 2.9);
  let peak = 0;

  for (let i = 0; i < samples.length; i++) {
    const t = i / (samples.length - 1), seconds = i / rate;
    const friction = Math.random() * 2 - 1;
    const speed = Math.sin(Math.PI * t);
    const grain = .93 + .07 * Math.sin(tau * (21 * seconds + 19 * seconds * seconds));
    const body = wood(friction, 540 + 360 * speed);
    const scrape = steel(friction, 1050 + 1250 * speed + 510 * t);
    const shimmer = edge(friction, 2850 + 1150 * t);
    const contact = smoothstep(0, .15, t) * (1 - smoothstep(.68, .94, t));
    const slide = (.54 * body + scrape + .31 * shimmer) * contact * grain;

    // A little steel resonance is exposed as the last contact with the wood falls away.
    const release = Math.max(0, (t - .78) * buffer.duration);
    const ring = smoothstep(.78, .805, t) * Math.exp(-release / .029)
      * (.088 * Math.sin(tau * 1540 * release) + .032 * Math.sin(tau * 2735 * release));
    samples[i] = (slide + ring) * (1 - smoothstep(.95, 1, t));
    peak = Math.max(peak, Math.abs(samples[i]));
  }

  const scale = .8 / (peak || 1);
  for (let i = 0; i < samples.length; i++) samples[i] *= scale;
  return buffer;
}
