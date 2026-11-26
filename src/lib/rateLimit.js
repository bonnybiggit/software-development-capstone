export function createRateLimiter({ limit, windowMs = 60_000, now = () => Date.now(), maxEntries = 4096 }) {
  const windows = new Map();
  return (key) => {
    const time = now();
    const entry = windows.get(key);
    if (entry && time < entry.until) {
      if (entry.count >= limit) return Math.ceil((entry.until - time) / 1000);
      entry.count += 1;
      return 0;
    }
    if (windows.size >= maxEntries) {
      for (const [ip, window] of windows) {
        if (window.until <= time) windows.delete(ip);
      }
      if (windows.size >= maxEntries) return Math.ceil(windowMs / 1000);
    }
    windows.set(key, { count: 1, until: time + windowMs });
    return 0;
  };
}
