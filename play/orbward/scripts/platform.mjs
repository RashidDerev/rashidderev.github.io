// The portal adapter is optional. Local/standalone games make no SDK requests.
export async function connectPlatform() {
  const enabled = document.querySelector('meta[name="orbward-platform"]')?.content === "crazygames";
  let sdk = null;
  if (enabled) {
    try {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        const timer = setTimeout(() => reject(new Error("SDK load timeout")), 5000);
        script.src = "https://sdk.crazygames.com/crazygames-sdk-v3.js";
        script.async = true;
        script.onload = () => { clearTimeout(timer); resolve(); };
        script.onerror = () => { clearTimeout(timer); reject(new Error("SDK unavailable")); };
        document.head.append(script);
      });
      const candidate = window.CrazyGames?.SDK;
      if (candidate) {
        let timer;
        try {
          await Promise.race([candidate.init(), new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error("SDK init timeout")), 5000);
          })]);
        } finally { clearTimeout(timer); }
        if (["local", "crazygames"].includes(candidate.environment)) sdk = candidate;
      }
    } catch (error) { console.info("Playing without portal services:", error.message); }
  }
  let playing = false, loading = false;
  function call(method) {
    try { sdk?.game?.[method]?.(); } catch { /* Portal services never block play. */ }
  }
  return {
    deviceType: sdk?.user?.systemInfo?.device?.type ?? null,
    loadingStart() { if (!loading) { loading = true; call("loadingStart"); } },
    loadingStop() { if (loading) { loading = false; call("loadingStop"); } },
    setPlaying(value) {
      if (playing === value) return;
      playing = value;
      call(value ? "gameplayStart" : "gameplayStop");
    }
  };
}
