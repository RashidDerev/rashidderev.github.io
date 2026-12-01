// Choose a layout by primary input/device, not screen width or touch support alone.
export function createInputMode({ phonePreview = false, deviceType = null } = {}) {
  let detectedDevice = deviceType;
  const query = new URLSearchParams(location.search).get("controls");
  const buildMode = document.querySelector('meta[name="orbward-controls"]')?.content;
  const forced = phonePreview ? "mobile" : ["desktop", "mobile"].includes(buildMode) ? buildMode
    : ["desktop", "mobile"].includes(query) ? query : null;
  const coarse = matchMedia("(pointer: coarse)");
  const fine = matchMedia("(pointer: fine) and (hover: hover)");
  function detect() {
    if (forced) return forced === "mobile";
    if (["desktop", "mobile", "tablet"].includes(detectedDevice)) return detectedDevice !== "desktop";
    if (navigator.userAgentData?.mobile === true) return true;
    if (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) return true;
    // iPadOS can identify itself as a Mac in desktop browsing mode.
    if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) return true;
    return coarse.matches && !fine.matches;
  }
  let mobile = detect();
  const listeners = new Set();
  function refresh() {
    const next = detect();
    if (next === mobile) return;
    mobile = next;
    document.documentElement.classList.toggle("touch-controls", mobile);
    for (const listener of listeners) listener(mobile);
  }
  document.documentElement.classList.toggle("touch-controls", mobile);
  coarse.addEventListener("change", refresh);
  fine.addEventListener("change", refresh);
  return {
    get mobile() { return mobile; },
    useDeviceType(type) { detectedDevice = type; refresh(); },
    onChange(listener) { listeners.add(listener); }
  };
}
