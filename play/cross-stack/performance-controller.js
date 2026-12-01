const TIERS = [
  { name: 'high', width: 1920, height: 1080, samples: 2, reflectionScale: .5, reflectionFps: 30 },
  { name: 'balanced', width: 1600, height: 900, samples: 2, reflectionScale: .45, reflectionFps: 24 },
  { name: 'economy', width: 1280, height: 720, samples: 0, reflectionScale: .4, reflectionFps: 20 },
  { name: 'low', width: 960, height: 540, samples: 0, reflectionScale: .35, reflectionFps: 15 },
];

export function createPerformanceController() {
  const requested = new URL(location.href).searchParams.get('quality') ?? 'auto';
  const forced = TIERS.findIndex(tier => tier.name === requested);
  let index = Math.max(0, forced);
  let sampleStart = 0, elapsed = 0, expected = 0, frames = 0;
  let lastChange = performance.now();
  return {
    get settings() { return TIERS[index]; },
    record(now, interval, targetFps) {
      if (forced >= 0 || now - lastChange < 5000 || interval > 250) return false;
      if (!sampleStart) sampleStart = now;
      elapsed += interval; expected += 1000 / targetFps; frames++;
      if (now - sampleStart < 2500) return false;
      // Actual rendered cadence catches GPU backpressure as well as slow CPUs.
      // Leave healthy machines at full quality; never oscillate during a move.
      const overloaded = frames > 20 && elapsed > expected * 1.32;
      sampleStart = elapsed = expected = frames = 0;
      if (!overloaded || index === TIERS.length - 1) return false;
      index++; lastChange = now;
      return true;
    },
  };
}
